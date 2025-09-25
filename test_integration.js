const NODE_URL = "https://fullnode.testnet.aptoslabs.com/v1";

// Replace with your contract address after deployment
const MODULE_ADDRESS = "0x33510445cb3d5b3787473ee886e5e659a10e4218e0b667a1abdd87fd954eebd2";
const MODULE_NAME = "multisig";

async function callViewFunction(functionName, typeArguments = [], args = []) {
    const response = await fetch(`${NODE_URL}/view`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            function: `${MODULE_ADDRESS}::${MODULE_NAME}::${functionName}`,
            type_arguments: typeArguments,
            arguments: args,
        }),
    });
    
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    return await response.json();
}

async function testIntegration() {
    try {
        console.log("🧪 Testing MultiSig Smart Contract Integration...\n");

        // Check if registry is initialized
        console.log("1. Checking if registry is initialized...");
        try {
            const isInitialized = await client.view({
                function: `${MODULE_ADDRESS}::${MODULE_NAME}::is_registry_initialized`,
                type_arguments: [],
                arguments: [],
            });
            console.log(`   Registry initialized: ${isInitialized[0]}`);
        } catch (error) {
            console.log(`   Error checking registry: ${error.message}`);
        }

        // Get vault count
        console.log("\n2. Getting total vault count...");
        try {
            const vaultCount = await client.view({
                function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_count`,
                type_arguments: [],
                arguments: [],
            });
            console.log(`   Total vaults created: ${vaultCount[0]}`);
        } catch (error) {
            console.log(`   Error getting vault count: ${error.message}`);
        }

        // Get all vault owners
        console.log("\n3. Getting all vault owners...");
        try {
            const vaultOwners = await client.view({
                function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_all_vault_owners`,
                type_arguments: [],
                arguments: [],
            });
            console.log(`   Vault owners: ${vaultOwners[0].length} found`);
            vaultOwners[0].forEach((owner, index) => {
                console.log(`   ${index + 1}. ${owner}`);
            });
        } catch (error) {
            console.log(`   Error getting vault owners: ${error.message}`);
        }

        // Get all vault IDs
        console.log("\n4. Getting all vault IDs...");
        try {
            const vaultIds = await client.view({
                function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_all_vault_ids`,
                type_arguments: [],
                arguments: [],
            });
            console.log(`   Vault IDs: ${vaultIds[0]}`);

            // If there are vaults, get info for the first one
            if (vaultIds[0].length > 0) {
                const firstVaultId = vaultIds[0][0];
                console.log(`\n5. Getting info for vault ID ${firstVaultId}...`);
                
                try {
                    const vaultInfo = await client.view({
                        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_info`,
                        type_arguments: [],
                        arguments: [firstVaultId],
                    });
                    
                    const [id, name, owner, signaturesRequired, balance, createdAt] = vaultInfo;
                    console.log(`   ID: ${id}`);
                    console.log(`   Name: ${name}`);
                    console.log(`   Owner: ${owner}`);
                    console.log(`   Signatures Required: ${signaturesRequired}`);
                    console.log(`   Balance: ${balance} octas (${balance / 100000000} APT)`);
                    console.log(`   Created At: ${new Date(createdAt * 1000).toISOString()}`);
                    
                    // Get vault members
                    console.log(`\n6. Getting members for vault ID ${firstVaultId}...`);
                    const members = await client.view({
                        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_members`,
                        type_arguments: [],
                        arguments: [firstVaultId],
                    });
                    
                    const [memberAddresses, memberNames] = members;
                    console.log(`   Members (${memberAddresses.length}):`);
                    memberAddresses.forEach((address, index) => {
                        console.log(`   ${index + 1}. ${memberNames[index]} (${address})`);
                    });
                    
                } catch (error) {
                    console.log(`   Error getting vault info: ${error.message}`);
                }
            }
        } catch (error) {
            console.log(`   Error getting vault IDs: ${error.message}`);
        }

        console.log("\n✅ Integration test completed!");

    } catch (error) {
        console.error("❌ Test failed:", error.message);
    }
}

// Test with a sample user address
async function testUserFunctions() {
    console.log("\n🔍 Testing user-specific functions...\n");
    
    // Sample user address (replace with actual address for testing)
    const testUserAddress = "0x1234567890abcdef1234567890abcdef12345678";
    
    try {
        console.log(`Testing functions for user: ${testUserAddress}`);
        
        // Get user vault IDs
        console.log("\n1. Getting user vault IDs...");
        const userVaultIds = await client.view({
            function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_user_vault_ids`,
            type_arguments: [],
            arguments: [testUserAddress],
        });
        console.log(`   User is member of ${userVaultIds[0].length} vaults: ${userVaultIds[0]}`);
        
        // Get owner vault IDs
        console.log("\n2. Getting owner vault IDs...");
        const ownerVaultIds = await client.view({
            function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_owner_vault_ids`,
            type_arguments: [],
            arguments: [testUserAddress],
        });
        console.log(`   User owns ${ownerVaultIds[0].length} vaults: ${ownerVaultIds[0]}`);
        
    } catch (error) {
        console.log(`   Error testing user functions: ${error.message}`);
    }
}

// Run tests
async function runAllTests() {
    await testIntegration();
    await testUserFunctions();
}

runAllTests();