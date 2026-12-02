import { useCallback, useEffect, useState } from 'react'
import { HttpError, request } from '../api'

export type HostedTarget = {
  id: string; resourceId: string; name: string; app: string; container: string; group: string; account: string; provider: string
}
export type HostedObservation = {
  state: 'Serving' | 'NotReady' | 'Unavailable'; revision: string | null; image: string | null; health: string | null
  endpoint: string | null; observedUtc: string; drift: boolean | null; detail: string | null; canReview: boolean; canRegister: boolean
}
export type HostedOperation = {
  id: string; target: string; status: string; actor: string; image: string; publicationId: string; digest: string
  revision: string | null; error: string | null; requestedUtc: string; completedUtc: string | null
}
export type HostedRegistration = { id: string; fromProjectId: string; actor: string; observedUtc: string; registeredUtc: string }
type RegistryOrigin = { id: string; name: string; provisioningOperationId: string | null }
type Inventory = { registration: HostedRegistration | null; registry: RegistryOrigin | null; target: HostedTarget | null; operations: HostedOperation[]; observation: HostedObservation | null }
type Snapshot = { root: string; requestedOperation?: string; inventory?: Inventory; lastObserved?: HostedObservation; error?: string; retryable?: boolean }
export type HostedReview = { id: string; connectionId: string; publicationId: string; image: string; digest: string; target: HostedTarget; previousRevision: string; ticket: string }
export type DeploymentCandidate = { id: string; image: string }

export const describeCloudError = (reason: unknown) => reason instanceof Error ? reason.message : 'The hosted deployment service is unavailable.'
const privateFailure = (reason: unknown) => reason instanceof HttpError && [401, 403, 404].includes(reason.status)

export function readHostedDeployments(root: string, operation?: string, signal?: AbortSignal) {
  const query = operation ? '?' + new URLSearchParams({ operation }) : ''
  return request<Inventory>(root + '/deployments' + query, { signal })
}

export function useHostedDeployments(root: string, owner: boolean, watching: boolean, operation?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [generation, setGeneration] = useState(0)
  const refresh = useCallback(() => setGeneration(value => value + 1), [])
  useEffect(() => {
    if (!owner) { setSnapshot(undefined); return }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function read() {
      try {
        const inventory = await readHostedDeployments(root, operation, controller.signal)
        if (controller.signal.aborted) return
        setSnapshot(previous => {
          const priorTarget = previous?.inventory?.target
          const sameTarget = previous?.root === root && priorTarget && inventory.target &&
            priorTarget.resourceId === inventory.target.resourceId && priorTarget.container === inventory.target.container && priorTarget.id === inventory.target.id
          return { root, requestedOperation: operation, inventory, lastObserved: inventory.observation && inventory.observation.state !== 'Unavailable'
            ? inventory.observation : sameTarget ? previous?.lastObserved : undefined }
        })
        if (inventory.operations.some(job => job.status === 'DeployQueued')) timer = setTimeout(read, 2000)
        else if (watching && inventory.target) timer = setTimeout(read, 15000)
      } catch (reason) {
        if (controller.signal.aborted) return
        const denied = privateFailure(reason)
        setSnapshot(previous => ({ ...(previous?.root === root && !denied ? previous : {}), root, error: describeCloudError(reason), retryable: !denied }))
        if (watching && !denied) timer = setTimeout(read, 5000)
      }
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [root, owner, operation, watching, generation])
  const current = owner && snapshot?.root === root ? snapshot : undefined
  return { inventory: current?.inventory, lastObserved: current?.lastObserved, error: current?.error, canRetry: current?.retryable === true,
    lookupPending: !current || current.requestedOperation !== operation, refresh }
}
export type HostedDeployments = ReturnType<typeof useHostedDeployments>
