targetScope = 'resourceGroup'

param dataLocation string = 'Europe'

var suffix = uniqueString(resourceGroup().id)
resource email 'Microsoft.Communication/emailServices@2025-09-01' = {
  name: 'nuplane-email-${suffix}'
  location: 'global'
  properties: { dataLocation: dataLocation }
}
resource domain 'Microsoft.Communication/emailServices/domains@2025-09-01' = {
  parent: email
  name: 'AzureManagedDomain'
  location: 'global'
  properties: {
    domainManagement: 'AzureManaged'
    userEngagementTracking: 'Disabled'
  }
}
resource communication 'Microsoft.Communication/communicationServices@2025-09-01' = {
  name: 'nuplane-mail-${suffix}'
  location: 'global'
  properties: {
    dataLocation: dataLocation
    linkedDomains: [domain.id]
  }
}

output communicationId string = communication.id
output sender string = 'donotreply@${domain.properties.mailFromSenderDomain}'
