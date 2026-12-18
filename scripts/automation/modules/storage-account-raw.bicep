param storageAccountNameRaw string
param location string

resource storageAccountRaw 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageAccountNameRaw
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {}
}

resource rawBlobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = if (storageAccountNameRaw == 'saraprodstoreraw') {
  parent: storageAccountRaw
  name: 'default'
  properties: {
    deleteRetentionPolicy: {
      enabled: true
      days: 28
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: 28
    }
  }
}

resource rawManagementPolicy 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = if (storageAccountNameRaw == 'saraprodstoreraw') {
  parent: storageAccountRaw
  name: 'default'
  properties: {
    policy: {
      rules: [
        {
          name: 'mission-recordings-retention'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: {
              blobTypes: [
                'blockBlob'
              ]
            }
            actions: {
              baseBlob: {
                delete: {
                  daysAfterModificationGreaterThan: 90
                }
              }
              snapshot: {
                delete: {
                  daysAfterCreationGreaterThan: 90
                }
              }
              version: {
                delete: {
                  daysAfterCreationGreaterThan: 90
                }
              }
            }
          }
        }
      ]
    }
  }
}
