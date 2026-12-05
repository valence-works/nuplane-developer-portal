import { useEffect, useState, type FormEvent } from 'react'
import { HttpError, request, type Organization, type Session } from '../api'
import { OrganizationMembers } from './OrganizationMembers'

const inviteKey = 'nuplane.organization-invite'

export function readInvitation(): string | null {
  const hash = new URLSearchParams(location.hash.slice(1))
  if (hash.has('invite')) {
    const token = hash.get('invite')!
    sessionStorage.setItem(inviteKey, token)
    history.replaceState(null, '', location.pathname + location.search)
    return token
  }
  return sessionStorage.getItem(inviteKey)
}

export function clearInvitation() {
  sessionStorage.removeItem(inviteKey)
}

type Invite = { token: string | null; email: string; expiresUtc: string; emailDelivery: 'manual' | 'sent' | 'unconfirmed' }
type Preview = { organization: string; role: 'Owner' | 'Developer' }

function post<T>(path: string, csrfToken: string, body: object, signal?: AbortSignal) {
  return request<T>(path, {
    method: 'POST', headers: { 'X-CSRF': csrfToken, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  })
}

export function AcceptInvitation({ token, csrfToken, onClose }: {
  token: string; csrfToken: string; onClose: (accepted: boolean) => void
}) {
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [wrongAccount, setWrongAccount] = useState(false)
  const [busy, setBusy] = useState(false)

  function showError(reason: unknown) {
    setError(reason instanceof Error ? reason.message : 'Could not open this invitation.')
    setWrongAccount(reason instanceof HttpError && reason.status === 403)
  }

  useEffect(() => {
    const controller = new AbortController()
    post<Preview>('/api/invitations/preview', csrfToken, { token }, controller.signal)
      .then(setPreview, reason => { if (!controller.signal.aborted) showError(reason) })
    return () => controller.abort()
  }, [token, csrfToken])

  async function accept() {
    setBusy(true)
    try {
      await post('/api/invitations/redeem', csrfToken, { token })
      onClose(true)
    } catch (reason) { showError(reason) }
    finally { setBusy(false) }
  }

  return <section className="panel grid justify-items-start gap-3">
    <h1>Organization invitation</h1>
    {error ? <>
      <p className="notice" role="alert">{error}</p>
      {wrongAccount && <p>Use <strong>Sign out</strong> above, then sign in with the invited account to try again.</p>}
    </> : preview ? <>
      <p>Join <strong>{preview.organization}</strong> as a {preview.role.toLowerCase()}.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void accept()}>Accept invitation</button>
    </> : <p>Checking invitation…</p>}
    <button type="button" className="secondary" disabled={busy} onClick={() => onClose(false)}>Back to portal</button>
  </section>
}

function InviteForm({ title, button, submit, children }: {
  title: string; button: string; submit: (form: FormData) => Promise<Invite>; children: React.ReactNode
}) {
  const [invite, setInvite] = useState<Invite>()
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const url = invite?.token && `${location.origin}/#invite=${encodeURIComponent(invite.token)}`

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setInvite(undefined)
    setError('')
    setCopyStatus('')
    try {
      setInvite(await submit(new FormData(form)))
      form.reset()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create the invitation.') }
    finally { setBusy(false) }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus('Invitation link copied.')
    } catch { setCopyStatus('Select and copy the link from the field.') }
  }

  return <section className="panel">
    <h2>{title}</h2>
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => void issue(event)}>
      {children}
      <button className="primary" disabled={busy}>{button}</button>
    </form>
    {error && <p className="notice mt-3" role="alert">{error}</p>}
    {invite?.emailDelivery === 'sent' && <p className="mt-3 text-success" role="status">
      Invitation emailed to <strong>{invite.email}</strong>.
    </p>}
    {invite?.emailDelivery === 'unconfirmed' && <p className="notice mt-3" role="alert">
      Email delivery could not be confirmed. Resend the invitation to try again.
    </p>}
    {invite && url && <div className="mt-3 grid gap-2">
      <p>Share this private link with <strong>{invite.email}</strong>. It expires {new Date(invite.expiresUtc).toLocaleDateString()}.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-48 flex-1 gap-1">Invitation link
          <input className="field" readOnly value={url} onFocus={event => event.currentTarget.select()} />
        </label>
        <button type="button" className="secondary" onClick={() => void copy(url)}>Copy link</button>
      </div>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </div>}
  </section>
}

export function OrganizationSetup({ session, organization, onMembershipChanged }: {
  session: Session; organization?: Organization; onMembershipChanged: () => void
}) {
  const [invitationsRevision, setInvitationsRevision] = useState(0)
  return <>
    {session.canProvisionOrganizations && <InviteForm title="Create an organization" button="Create and invite owner"
      submit={form => post<Invite>('/api/operator/organizations', session.csrfToken, {
        name: form.get('name'), slug: form.get('slug'), ownerEmail: form.get('ownerEmail'), includeSampleProject: form.has('sampleProject'),
      })}>
      <label className="grid gap-1">Organization name<input className="field" name="name" maxLength={160} required /></label>
      <label className="grid gap-1">Organization slug<input className="field" name="slug" minLength={3} maxLength={80} required /></label>
      <label className="grid gap-1">Owner email<input className="field" type="email" name="ownerEmail" maxLength={254} required /></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="sampleProject" /> Include the sample project</label>
    </InviteForm>}
    {session.canProvisionOrganizations && <details>
      <summary>Replace a first-owner invitation</summary>
      <div className="mt-3">
        <InviteForm title="Replace first-owner invitation" button="Replace invitation"
          submit={form => post<Invite>(`/api/operator/organizations/${encodeURIComponent(String(form.get('slug')))}/owner-invitations`,
            session.csrfToken, { email: form.get('ownerEmail') })}>
          <label className="grid gap-1">Existing organization slug<input className="field" name="slug" minLength={3} maxLength={80} required /></label>
          <label className="grid gap-1">First-owner email<input className="field" type="email" name="ownerEmail" maxLength={254} required /></label>
        </InviteForm>
      </div>
    </details>}
    {organization?.role === 'Owner' && <>
      <OrganizationMembers organization={organization} token={session.csrfToken} invitationsRevision={invitationsRevision}
        onMembershipChanged={onMembershipChanged} />
      <InviteForm title="Invite a member" button="Create invitation" submit={async form => {
        const invite = await post<Invite>(`/api/orgs/${organization.id}/invitations`, session.csrfToken, {
          email: form.get('email'), role: form.get('role'),
        })
        setInvitationsRevision(value => value + 1)
        return invite
      }}>
        <label className="grid gap-1">Invitee email<input className="field" type="email" name="email" maxLength={254} required /></label>
        <div className="grid gap-1">
          <label htmlFor="invitation-role">Invitation role</label>
          <select name="role" id="invitation-role"><option>Developer</option><option>Owner</option></select>
        </div>
      </InviteForm>
    </>}
  </>
}
