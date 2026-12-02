export type RegistrySource = { id: string; name: string; registry: string; namespace: string }
export type RuntimeSources = {
  enabled: boolean; canManage: boolean; target: string; berth: string; sources: RegistrySource[]
}

export type ExternalImage = {
  sourceId: string; registry: string; repository: string; image: string; reference: string
  sourceDigest: string; digest: string; platform: string; verification: string
}

export type ImageReview = ExternalImage & { ticket: string }
export type ExternalLaunch = {
  id: string; name: string; containerPort: number | null; appPath: string | null; review: ImageReview
}
