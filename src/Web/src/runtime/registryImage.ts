export type RegistrySource = { id: string; name: string; registry: string; namespace: string }
export type RuntimeSources = {
  enabled: boolean; canManage: boolean; target: string; berth: string; sources: RegistrySource[]
}

export type OrchardBinding = {
  id: string; version: string; schemaVersion?: number; contractDigest?: string; volumeName: string; volumeId: string; mountPath: string
  storageState: 'New' | 'Retained' | 'Missing' | 'Conflict' | 'Unavailable'
  database: string; databasePath: string; recipe: string; readinessPath: string
  placement?: { environmentName: string; serviceName: string; targetId: string; engine: string }
}

export type ExternalImage = {
  template?: OrchardBinding | null
  sourceId: string; registry: string; repository: string; image: string; reference: string
  sourceDigest: string; digest: string; platform: string; verification: string
}

export type ImageReview = ExternalImage & { ticket: string }
export type ExternalLaunch = {
  id: string; name: string; containerPort: number | null; appPath: string | null; review: ImageReview
}
