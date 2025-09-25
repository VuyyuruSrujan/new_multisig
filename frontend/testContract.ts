import { AptosClient } from 'aptos';

// Simple test script to verify contract deployment and functions
const MODULE_ADDRESS = "0x125687142399bb01b28ecb7acfbf43e3dc9cdf89ac1ef517f695e24203a9faf4";
const MODULE_NAME = "multisig";
const NODE_URL = "https://fullnode.testnet.aptoslabs.com/v1";

const client = new AptosClient(NODE_URL);

async function testContract() {
  try {
    console.log("Testing contract at:", MODULE_ADDRESS);
    
    // Test if we can call a simple view function with a test address
    const testAddress = "0x1";
    
    console.log("Calling get_user_vault_ids for test address:", testAddress);
    const result = await client.view({
      function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_user_vault_ids`,
      type_arguments: [],
      arguments: [testAddress],
    });
    
    console.log("Result:", result);
    
  } catch (error) {
    console.error("Error calling contract function:", error);
  }
}

// Export for use in components
export { testContract };