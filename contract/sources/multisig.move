module meena_add::multisig {
    use std::string::String;
    use std::vector;
    use std::signer;
    use std::bcs;
    use aptos_framework::aptos_coin::AptosCoin;
    use aptos_framework::coin;
    use aptos_std::table::{Self, Table};
    use aptos_framework::account;

    // ================================ STRUCTS ================================

    /// Main vault registry that stores all vault information
    struct VaultRegistry has key {
        vault_counter: u64,
        vaults: Table<u64, VaultInfo>,  // vault_id -> VaultInfo
        user_vaults: Table<address, vector<u64>>, // user_address -> vector of vault IDs
        owner_vaults: Table<address, vector<u64>>, // owner_address -> vector of owned vault IDs
        vault_owners: vector<address>, // keep track of all vault owners
        transactions: Table<u64, vector<VaultTransaction>>, // vault_id -> vector of transactions
        transaction_counter: u64,
    }

    /// Transaction record for vault operations
    struct VaultTransaction has store, copy, drop {
        id: u64,
        vault_id: u64,
        transaction_type: String, // "deposit", "withdraw", "create"
        from_address: address,
        to_address: address,
        amount: u64,
        tx_hash: String,
        timestamp: u64,
        description: String,
    }

    /// Information about a single vault
    struct VaultInfo has store {
        id: u64,
        name: String,
        owner: address,
        resource_account: address,  // The resource account address for this vault
        members: vector<address>,
        member_names: vector<String>,
        signatures_required: u8,
        balance: u64,
        created_at: u64,
    }

    // ================================ ERRORS ================================

    const E_REGISTRY_NOT_INITIALIZED: u64 = 1;
    const E_VAULT_NOT_FOUND: u64 = 2;
    const E_NOT_VAULT_MEMBER: u64 = 3;
    const E_INVALID_SIGNATURES_REQUIRED: u64 = 4;
    const E_VAULT_ALREADY_EXISTS: u64 = 5;
    const E_EMPTY_VAULT_NAME: u64 = 6;
    const E_NO_MEMBERS: u64 = 7;

    // ================================ INITIALIZATION ================================

    /// Initialize the vault registry (only called once by deployer)
    public entry fun initialize_vault_registry(deployer: &signer) {
        let deployer_address = signer::address_of(deployer);
        
        if (!exists<VaultRegistry>(deployer_address)) {
            move_to(deployer, VaultRegistry {
                vault_counter: 0,
                vaults: table::new(),
                user_vaults: table::new(),
                owner_vaults: table::new(),
                vault_owners: vector::empty<address>(),
                transactions: table::new(),
                transaction_counter: 0,
            });
        };
    }

    // ================================ VAULT CREATION ================================

    /// Create a new vault
    public entry fun create_vault(
        creator: &signer,
        vault_name: String,
        member_addresses: vector<address>,
        member_names: vector<String>,
        signatures_required: u8
    ) acquires VaultRegistry {
        let creator_address = signer::address_of(creator);
        
        // Validate only minimal requirements
        assert!(!std::string::is_empty(&vault_name), E_EMPTY_VAULT_NAME);
        assert!(!vector::is_empty(&member_addresses), E_NO_MEMBERS);
        assert!(signatures_required > 0 && (signatures_required as u64) <= vector::length(&member_addresses), E_INVALID_SIGNATURES_REQUIRED);
        assert!(vector::length(&member_addresses) == vector::length(&member_names), E_INVALID_SIGNATURES_REQUIRED);
        // No address validation: any address is accepted as a member

        // Ensure registry is initialized
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);

        // Get registry
        let registry = borrow_global_mut<VaultRegistry>(@meena_add);

        // Create vault info
        let vault_id = registry.vault_counter + 1;
        
        // Create a unique seed for this vault's resource account
        // Include vault_id, creator address, and current counter for uniqueness
        let seed_bytes = bcs::to_bytes(&vault_id);
        vector::append(&mut seed_bytes, bcs::to_bytes(&creator_address));
        vector::append(&mut seed_bytes, bcs::to_bytes(&registry.vault_counter));
        
        // Create resource account for this vault
        let (resource_signer, _resource_cap) = account::create_resource_account(creator, seed_bytes);
        let resource_address = signer::address_of(&resource_signer);
        
        let vault_info = VaultInfo {
            id: vault_id,
            name: vault_name,
            owner: creator_address,
            resource_account: resource_address,
            members: member_addresses,
            member_names,
            signatures_required,
            balance: 0,
            created_at: aptos_framework::timestamp::now_seconds(),
        };

        // Store vault with vault_id as key
        table::add(&mut registry.vaults, vault_id, vault_info);
        registry.vault_counter = vault_id;

        // Add creator to vault_owners if not already present
        let found = false;
        let len = vector::length(&registry.vault_owners);
        let i = 0;
        while (i < len) {
            if (*vector::borrow(&registry.vault_owners, i) == creator_address) {
                found = true;
                break;
            };
            i = i + 1;
        };
        if (!found) {
            vector::push_back(&mut registry.vault_owners, creator_address);
        };

        // Add vault to owner's vault list
        if (!table::contains(&registry.owner_vaults, creator_address)) {
            table::add(&mut registry.owner_vaults, creator_address, vector::empty<u64>());
        };
        let owner_vaults = table::borrow_mut(&mut registry.owner_vaults, creator_address);
        vector::push_back(owner_vaults, vault_id);

        // Add vault to each member's vault list
        let i = 0;
        let members_len = vector::length(&member_addresses);
        while (i < members_len) {
            let member = *vector::borrow(&member_addresses, i);
            if (!table::contains(&registry.user_vaults, member)) {
                table::add(&mut registry.user_vaults, member, vector::empty<u64>());
            };
            let member_vaults = table::borrow_mut(&mut registry.user_vaults, member);
            vector::push_back(member_vaults, vault_id);
            i = i + 1;
        };
    }

    // ================================ VIEW FUNCTIONS ================================

    /// Get all vault owners (returns addresses of vault creators)
    #[view]
    public fun get_all_vault_owners(): vector<address> acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        let registry = borrow_global<VaultRegistry>(@meena_add);
        registry.vault_owners
    }

    /// Get all vault IDs
    #[view]
    public fun get_all_vault_ids(): vector<u64> acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        let registry = borrow_global<VaultRegistry>(@meena_add);
        let vault_ids = vector::empty<u64>();
        let i = 1;
        while (i <= registry.vault_counter) {
            vector::push_back(&mut vault_ids, i);
            i = i + 1;
        };
        vault_ids
    }

    /// Check if user is a member of a specific vault
    #[view]
    public fun is_user_vault_member(user_address: address, vault_id: u64): bool acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        
        if (!table::contains(&registry.vaults, vault_id)) {
            return false
        };
        
        let vault_info = table::borrow(&registry.vaults, vault_id);
        vector::contains(&vault_info.members, &user_address)
    }

    /// Get vault information by ID
    #[view]
    public fun get_vault_info(vault_id: u64): (u64, String, address, address, u8, u64, u64) acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        assert!(table::contains(&registry.vaults, vault_id), E_VAULT_NOT_FOUND);
        
        let vault_info = table::borrow(&registry.vaults, vault_id);
        (
            vault_info.id,
            vault_info.name,
            vault_info.owner,
            vault_info.resource_account,
            vault_info.signatures_required,
            vault_info.balance,
            vault_info.created_at
        )
    }

    /// Get vault members and their names by ID
    #[view]
    public fun get_vault_members(vault_id: u64): (vector<address>, vector<String>) acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        assert!(table::contains(&registry.vaults, vault_id), E_VAULT_NOT_FOUND);
        
        let vault_info = table::borrow(&registry.vaults, vault_id);
        (vault_info.members, vault_info.member_names)
    }

    /// Get all vault IDs where user is a member
    #[view]
    public fun get_user_vault_ids(user_address: address): vector<u64> acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        
        if (!table::contains(&registry.user_vaults, user_address)) {
            return vector::empty<u64>()
        };
        
        *table::borrow(&registry.user_vaults, user_address)
    }

    /// Get all vault IDs owned by user
    #[view]
    public fun get_owner_vault_ids(owner_address: address): vector<u64> acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        
        if (!table::contains(&registry.owner_vaults, owner_address)) {
            return vector::empty<u64>()
        };
        
        *table::borrow(&registry.owner_vaults, owner_address)
    }

    // ================================ DEPOSIT FUNCTIONS ================================

    /// Deposit APT to vault
    public entry fun deposit_to_vault(
        depositor: &signer,
        vault_id: u64,
        amount: u64
    ) acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global_mut<VaultRegistry>(@meena_add);
        assert!(table::contains(&registry.vaults, vault_id), E_VAULT_NOT_FOUND);
        
        let depositor_address = signer::address_of(depositor);
        
        // Check if depositor is a vault member and get resource account
        let (resource_account, is_member) = {
            let vault_info = table::borrow(&registry.vaults, vault_id);
            (vault_info.resource_account, vector::contains(&vault_info.members, &depositor_address))
        };
        assert!(is_member, E_NOT_VAULT_MEMBER);
        
        // Transfer coins from depositor to vault's resource account
        coin::transfer<AptosCoin>(depositor, resource_account, amount);
        
        // Update vault balance - get actual balance from resource account
        let actual_balance = coin::balance<AptosCoin>(resource_account);
        let vault_info_mut = table::borrow_mut(&mut registry.vaults, vault_id);
        vault_info_mut.balance = actual_balance;
        
        // Record transaction
        registry.transaction_counter = registry.transaction_counter + 1;
        let transaction = VaultTransaction {
            id: registry.transaction_counter,
            vault_id,
            transaction_type: std::string::utf8(b"deposit"),
            from_address: depositor_address,
            to_address: resource_account,
            amount,
            tx_hash: std::string::utf8(b""), // Will be updated by frontend
            timestamp: aptos_framework::timestamp::now_seconds(),
            description: std::string::utf8(b"Deposit to vault"),
        };
        
        // Add transaction to vault's transaction list
        if (!table::contains(&registry.transactions, vault_id)) {
            table::add(&mut registry.transactions, vault_id, vector::empty<VaultTransaction>());
        };
        let vault_transactions = table::borrow_mut(&mut registry.transactions, vault_id);
        vector::push_back(vault_transactions, transaction);
    }

    /// Update transaction hash after transaction is submitted
    public entry fun update_transaction_hash(
        _user: &signer,
        vault_id: u64,
        tx_hash: String
    ) acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global_mut<VaultRegistry>(@meena_add);
        
        if (table::contains(&registry.transactions, vault_id)) {
            let vault_transactions = table::borrow_mut(&mut registry.transactions, vault_id);
            let len = vector::length(vault_transactions);
            if (len > 0) {
                let last_transaction = vector::borrow_mut(vault_transactions, len - 1);
                last_transaction.tx_hash = tx_hash;
            };
        };
    }

    /// Get vault resource account address by ID
    #[view]
    public fun get_vault_resource_account(vault_id: u64): address acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        assert!(table::contains(&registry.vaults, vault_id), E_VAULT_NOT_FOUND);
        
        let vault_info = table::borrow(&registry.vaults, vault_id);
        vault_info.resource_account
    }

    /// Get vault balance by ID (gets actual balance from resource account)
    #[view]
    public fun get_vault_balance(vault_id: u64): u64 acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        assert!(table::contains(&registry.vaults, vault_id), E_VAULT_NOT_FOUND);
        
        let vault_info = table::borrow(&registry.vaults, vault_id);
        coin::balance<AptosCoin>(vault_info.resource_account)
    }

    /// Get transaction history for a vault
    #[view]
    public fun get_vault_transactions(vault_id: u64): vector<VaultTransaction> acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        
        if (table::contains(&registry.transactions, vault_id)) {
            *table::borrow(&registry.transactions, vault_id)
        } else {
            vector::empty<VaultTransaction>()
        }
    }

    // ================================ HELPER FUNCTIONS ================================

    /// Check if registry is initialized
    #[view]
    public fun is_registry_initialized(): bool {
        exists<VaultRegistry>(@meena_add)
    }

    /// Get total number of vaults
    #[view]
    public fun get_vault_count(): u64 acquires VaultRegistry {
        assert!(exists<VaultRegistry>(@meena_add), E_REGISTRY_NOT_INITIALIZED);
        
        let registry = borrow_global<VaultRegistry>(@meena_add);
        registry.vault_counter
    }
}
