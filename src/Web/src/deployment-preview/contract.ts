export type PlacementRef = {
  id: string; serviceId: string; name: string; projectId: string; projectName: string; revision: number
}
export type ChangeStep = {
  id: string; action: 'Create' | 'Reuse' | 'Update'; title: string; detail: string; dependsOn: string[]
}
export type DeploymentPreview = {
  blueprint: string; version: number; fingerprint: string
  environment: { id: string; name: string; revision: number }
  application: PlacementRef; monitor: PlacementRef | null
  steps: ChangeStep[]
  binding: { kind: 'HttpEndpoint'; source: string; target: string }
  dataPolicy: string; secretReferences: string[]; requirements: string[]
}
