targetScope = 'resourceGroup'

param location string = resourceGroup().location
param portalDatabaseServiceObjective string = 'S0'
@secure()
param sqlAdministratorPassword string

resource server 'Microsoft.Sql/servers@2023-08-01-preview' = {
  name: 'nuplane-stage-${uniqueString(resourceGroup().id)}'
  location: location
  properties: {
    administratorLogin: 'nuplane_deployer'
    administratorLoginPassword: sqlAdministratorPassword
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    version: '12.0'
  }
}

// Route Container Apps connections through the SQL gateway on port 1433.
resource connectionPolicy 'Microsoft.Sql/servers/connectionPolicies@2025-01-01' = {
  parent: server
  name: 'Default'
  properties: { connectionType: 'Proxy' }
}

// The staging apps reach this server over Azure's network with their own database credentials.
resource azureServices 'Microsoft.Sql/servers/firewallRules@2023-08-01-preview' = {
  parent: server
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

resource databases 'Microsoft.Sql/servers/databases@2023-08-01-preview' = [for dbName in ['portal', 'keycloak']: {
  parent: server
  name: dbName
  location: location
  sku: dbName == 'portal' ? { name: portalDatabaseServiceObjective, tier: 'Standard' } : { name: 'Basic', tier: 'Basic' }
  properties: { maxSizeBytes: 2147483648 }
}]

output serverName string = server.name
output sqlHost string = server.properties.fullyQualifiedDomainName
