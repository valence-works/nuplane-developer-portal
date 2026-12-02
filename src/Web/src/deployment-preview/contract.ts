export type PlacementRef = {
  id: string; serviceId: string; name: string; projectId: string | null; projectName: string; revision: number
}
export type ChangeStep = {
  id: string; action: 'Create' | 'Reuse' | 'Update'; title: string; detail: string; dependsOn: string[]
}
export type PreviewRequirement = {
  kind: 'HttpEndpoint' | 'MonitorArtifact' | 'RetainedStorage'
  resource: 'application' | 'monitor' | 'data'
  detail: string
}
export type SecretReference = { kind: 'SecretReference'; resource: 'monitor'; id: string }
export type DeploymentPreview = {
  blueprint: string; version: number; fingerprint: string
  environment: { id: string; name: string; revision: number }
  application: PlacementRef; monitor: PlacementRef | null
  steps: ChangeStep[]
  binding: { kind: 'HttpEndpoint'; source: string; target: string }
  dataPolicy: string; secretReferences: SecretReference[]; requirements: PreviewRequirement[]
}

export function endpointHealthTitle(connection?: string | null, unavailable = false) {
  if (connection === 'ApplicationChanged' || connection === 'PlacementChanged') return 'Last sample for the original application'
  return unavailable ? 'Last reported endpoint health' : 'Current endpoint health'
}

export function connectionChange(connection?: string | null, state?: string, policy?: string) {
  if (connection === 'CheckChanged') return 'The reviewed Kuma check could not be verified. Inspect the check in Kuma.'
  if (connection === 'PlacementChanged') return 'The reviewed placement changed. These samples belong to the original deployment.'
  if (state === 'NeedsReview' && connection !== 'ApplicationChanged') return 'The reviewed deployment or its authorization changed. A new review is required.'
  if (connection === 'ApplicationRestarted' && policy) return 'The same application restarted. Packboat will reconnect its reviewed endpoint automatically.'
  if (connection === 'ApplicationChanged') return 'The reviewed application instance changed. Review the replacement and its endpoint.'
  if (connection === 'ApplicationRestarted') return 'The application restarted with a new network namespace. The relay is still attached to its previous one.'
}
