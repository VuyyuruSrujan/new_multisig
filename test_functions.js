const { AptosClient } = require('aptos');

const NODE_URL = 'https://fullnode.testnet.aptoslabs.com/v1';
const MODULE_ADDRESS = '0x125687142399bb01b28ecb7acfbf43e3dc9cdf89ac1ef517f695e24203a9faf4';
const MODULE_NAME = 'multisig';

const client = new AptosClient(NODE_URL);

async function testFunctions() {
  try {
    console.log('Testing view functions...');
    
    // Test vault count
    const countResult = await client.view({
      function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_count`,
      type_arguments: [],
      arguments: [],
    });
    console.log('Vault count:', countResult[0]);
    
    // Test vault transactions for vault 1
    const transactionsResult = await client.view({
      function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_transactions`,
      type_arguments: [],
      arguments: ["1"],
    });
    console.log('Transactions for vault 1:', JSON.stringify(transactionsResult[0], null, 2));
    
    // Test vault balance for vault 1
    const balanceResult = await client.view({
      function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_balance`,
      type_arguments: [],
      arguments: ["1"],
    });
    console.log('Balance for vault 1:', balanceResult[0], 'octas =', parseInt(balanceResult[0]) / 100000000, 'APT');
    
    // Test vault resource account for vault 1
    const resourceAccountResult = await client.view({
      function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_resource_account`,
      type_arguments: [],
      arguments: ["1"],
    });
    console.log('Resource account for vault 1:', resourceAccountResult[0]);
    
  } catch (error) {
    console.error('Error:', error);
  }
}

testFunctions();