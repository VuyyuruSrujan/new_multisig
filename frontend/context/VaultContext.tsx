import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Vault, WithdrawalRequest, Transaction, TransactionHistory } from '@/types/vault';
import { toast } from '@/hooks/use-toast';
import { NETWORK, MODULE_ADDRESS } from '../constants';
import { AptosClient } from 'aptos';

interface VaultContextType {
  vaults: Vault[];
  withdrawalRequests: WithdrawalRequest[];
  transactions: Transaction[];
  currentUser: string;
  availableAccounts: { address: string; name: string }[];
  isLoading: boolean;
  setCurrentUser: (address: string) => void;
  createVault: (vault: Omit<Vault, 'id' | 'createdAt'>) => void;
  refreshVaults: () => void;
  deposit: (vaultId: string, amount: number) => Promise<boolean>;
  requestWithdrawal: (vaultId: string, amount: number, purpose: string) => void;
  approveRequest: (requestId: string) => void;
  rejectRequest: (requestId: string) => void;
  getVaultById: (id: string) => Vault | undefined;
  getRequestsForVault: (vaultId: string) => WithdrawalRequest[];
  getTransactionsForVault: (vaultId: string) => Transaction[];
  getTransactionHistory: (vaultId: string) => Promise<TransactionHistory[]>;
  getVaultResourceAccount: (vaultId: string) => Promise<{address: string; balance: number} | null>;
}

const VaultContext = createContext<VaultContextType | undefined>(undefined);

export const useVault = () => {
  const context = useContext(VaultContext);
  if (!context) {
    throw new Error('useVault must be used within a VaultProvider');
  }
  return context;
};

const NODE_URL = `https://fullnode.${NETWORK}.aptoslabs.com/v1`;
const MODULE_NAME = "multisig";
const client = new AptosClient(NODE_URL);

const availableAccounts = [
  { address: '0x1234...5678', name: 'Account 1' },
  { address: '0x9876...5432', name: 'Account 2' },
  { address: '0xabcd...efgh', name: 'Account 3' },
];

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [currentUser, setCurrentUser] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Get current user from wallet
  useEffect(() => {
    const getCurrentUser = async () => {
      console.log('Attempting to get current user...');
      if (window.aptos) {
        try {
          const isConnected = await window.aptos.isConnected();
          console.log('Wallet connected:', isConnected);
          if (isConnected) {
            const account = await window.aptos.account();
            console.log('Account from wallet:', account);
            setCurrentUser(account.address);
          }
        } catch (error) {
          console.error('Error getting current user:', error);
        }
      } else {
        console.log('Aptos wallet not available');
      }
    };
    getCurrentUser();
  }, []);

  // Fetch all vaults from blockchain where current user is a member
  const fetchVaultsFromBlockchain = useCallback(async () => {
    if (!currentUser) {
      console.log('No current user, skipping vault fetch');
      return;
    }
    
    console.log('Fetching vaults for user:', currentUser);
    console.log('Using MODULE_ADDRESS:', MODULE_ADDRESS);
    
    setIsLoading(true);
    try {
      // Get all vault IDs where user is a member
      const userVaultIdsResult = await client.view({
        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_user_vault_ids`,
        type_arguments: [],
        arguments: [currentUser],
      });
      
      console.log('User vault IDs result:', userVaultIdsResult);
      const vaultIds = userVaultIdsResult[0] as number[] || [];
      console.log('Parsed vault IDs:', vaultIds);
      
      const userVaults: Vault[] = [];
      
      // Get info for each vault
      for (const vaultId of vaultIds) {
        try {
          // Get vault info
          const vaultInfoResult = await client.view({
            function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_info`,
            type_arguments: [],
            arguments: [vaultId.toString()],
          });
          
          const [id, name, owner, resourceAccount, requiredSignatures, balance, createdAt] = vaultInfoResult as [number, string, string, string, number, number, number];
          
          // Get actual vault balance from resource account
          let actualBalance = balance / 100000000; // Fallback to stored balance
          try {
            const balanceResult = await client.view({
              function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_balance`,
              type_arguments: [],
              arguments: [vaultId.toString()],
            });
            actualBalance = parseInt(balanceResult[0] as string) / 100000000; // Convert from octas to APT
          } catch (balanceError) {
            console.warn(`Could not get actual balance for vault ${vaultId}, using stored balance`);
          }
          
          // Get members
          const membersResult = await client.view({
            function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_members`,
            type_arguments: [],
            arguments: [vaultId.toString()],
          });
          
          const [memberAddresses, memberNames] = membersResult as [string[], string[]];
          
            const vault: Vault = {
              id: id.toString(),
              name,
              members: memberAddresses,
              signaturesRequired: requiredSignatures,
              balance: actualBalance,
              createdAt: new Date(createdAt * 1000), // Convert from seconds to milliseconds
              ownerAddress: owner, // Store the actual vault owner address
              resourceAccount: resourceAccount, // Store the resource account address
            };
            
            console.log('Created vault object:', vault);
            userVaults.push(vault);
        } catch (error) {
          console.error(`Error fetching vault ${vaultId}:`, error);
        }
      }
      
      console.log('Final userVaults array:', userVaults);
      setVaults(userVaults);
    } catch (error) {
      console.error('Error fetching vaults:', error);
      toast({
        title: "Error Loading Vaults",
        description: "Could not fetch your vaults from the blockchain. Please try refreshing.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]); // Depend only on currentUser

  // Refresh vaults when current user changes
  useEffect(() => {
    if (currentUser) {
      fetchVaultsFromBlockchain();
    }
  }, [currentUser]);

  // Check for expired requests
  useEffect(() => {
    const interval = setInterval(() => {
      setWithdrawalRequests((prev: WithdrawalRequest[]) => 
        prev.map((request: WithdrawalRequest) => {
          if (request.status === 'pending' && new Date() > request.expiresAt) {
            // Add expiration transaction
            const expiredTransaction: Transaction = {
              id: Date.now().toString(),
              vaultId: request.vaultId,
              type: 'rejection',
              withdrawalRequestId: request.id,
              from: 'system',
              timestamp: new Date(),
            };
            setTransactions((t: Transaction[]) => [...t, expiredTransaction]);
            
            return { ...request, status: 'expired' as const };
          }
          return request;
        })
      );
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const refreshVaults = useCallback(() => {
    fetchVaultsFromBlockchain();
  }, [fetchVaultsFromBlockchain]);

  const createVault = (_vaultData: Omit<Vault, 'id' | 'createdAt'>) => {
    // This is now called after successful blockchain transaction
    // Add a delay before refreshing to allow blockchain to process
    console.log('Vault creation confirmed, refreshing vault list...');
    setTimeout(() => {
      fetchVaultsFromBlockchain();
    }, 2000); // Wait 2 seconds for blockchain to process
    
    toast({
      title: "Vault Created",
      description: "Vault has been successfully created on blockchain. Refreshing vault list...",
    });
  };

  const deposit = async (vaultId: string, amount: number): Promise<boolean> => {
    if (!currentUser || !window.aptos) {
      toast({ title: "Error", description: "Wallet not connected", variant: "destructive" });
      return false;
    }

    try {
      // Convert APT to octas (1 APT = 100,000,000 octas)
      const amountInOctas = Math.floor(amount * 100000000);

      const payload = {
        type: "entry_function_payload",
        function: `${MODULE_ADDRESS}::multisig::deposit_to_vault`,
        type_arguments: [],
        arguments: [vaultId, amountInOctas.toString()],
      };

      const response = await window.aptos.signAndSubmitTransaction({ payload });
      if (!response?.hash) throw new Error("Transaction failed");
      
      await client.waitForTransaction(response.hash);

      // Update transaction hash in smart contract
      try {
        const updatePayload = {
          type: "entry_function_payload",
          function: `${MODULE_ADDRESS}::multisig::update_transaction_hash`,
          type_arguments: [],
          arguments: [vaultId, response.hash],
        };

        const updateResponse = await window.aptos.signAndSubmitTransaction({ payload: updatePayload });
        await client.waitForTransaction(updateResponse.hash);
      } catch (updateError) {
        console.warn('Failed to update transaction hash:', updateError);
        // Continue anyway as the deposit was successful
      }

      // Refresh vaults to show updated balance
      fetchVaultsFromBlockchain();

      toast({
        title: "Deposit Successful",
        description: `${amount} APT deposited successfully! Tx: ${response.hash.slice(0, 10)}...`,
      });

      return true;
    } catch (error: any) {
      console.error('Deposit failed:', error);
      toast({
        title: "Deposit Failed",
        description: error?.message || "Failed to deposit funds",
        variant: "destructive",
      });
      return false;
    }
  };

  const getTransactionHistory = useCallback(async (vaultId: string): Promise<TransactionHistory[]> => {
    try {
      // Get transaction history from smart contract
      const transactionsResult = await client.view({
        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_transactions`,
        type_arguments: [],
        arguments: [vaultId],
      });
      
      const transactions = transactionsResult[0] as any[] || [];
      return transactions.map((tx: any) => ({
        id: tx.id?.toString() || '',
        type: tx.transaction_type || 'deposit',
        amount: parseInt(tx.amount || '0') / 100000000, // Convert from octas to APT
        txHash: tx.tx_hash || '',
        timestamp: new Date(parseInt(tx.timestamp || '0') * 1000),
        description: tx.description || '',
        from: tx.from_address || '',
        to: tx.to_address || '',
      }));
    } catch (error) {
      console.error('Error fetching transaction history:', error);
      return [];
    }
  }, []); // Empty dependency array since it doesn't depend on any changing values

  const getVaultResourceAccount = useCallback(async (vaultId: string): Promise<{address: string; balance: number} | null> => {
    try {
      // Get vault resource account address
      const resourceAccountResult = await client.view({
        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_resource_account`,
        type_arguments: [],
        arguments: [vaultId],
      });
      
      const resourceAccount = resourceAccountResult[0] as string;
      
      // Get vault balance from resource account
      const balanceResult = await client.view({
        function: `${MODULE_ADDRESS}::${MODULE_NAME}::get_vault_balance`,
        type_arguments: [],
        arguments: [vaultId],
      });
      
      const balance = parseInt(balanceResult[0] as string) / 100000000; // Convert from octas to APT
      
      return {
        address: resourceAccount,
        balance: balance
      };
    } catch (error) {
      console.error('Error fetching vault resource account:', error);
      return null;
    }
  }, []); // Empty dependency array since it doesn't depend on any changing values

  const requestWithdrawal = (vaultId: string, amount: number, purpose: string) => {
    const vault = vaults.find((v: Vault) => v.id === vaultId);
    if (!vault) return;

    if (amount > vault.balance) {
      toast({
        title: "Insufficient Balance",
        description: "Not enough funds in vault for this withdrawal.",
        variant: "destructive",
      });
      return;
    }

    const request: WithdrawalRequest = {
      id: `request-${Date.now()}`,
      vaultId,
      requesterId: currentUser,
      amount,
      purpose,
      approvals: [currentUser], // Requester auto-approves
      rejections: [],
      status: 'pending',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
    };

    setWithdrawalRequests((prev: WithdrawalRequest[]) => [...prev, request]);

    const transaction: Transaction = {
      id: Date.now().toString(),
      vaultId,
      type: 'withdrawal_request',
      amount,
      from: currentUser,
      purpose,
      withdrawalRequestId: request.id,
      timestamp: new Date(),
    };
    setTransactions((prev: Transaction[]) => [...prev, transaction]);

    toast({
      title: "Withdrawal Requested",
      description: `Request for ${amount} tokens has been submitted.`,
    });
  };

  const approveRequest = (requestId: string) => {
    setWithdrawalRequests(prev => 
      prev.map(request => {
        if (request.id === requestId && !request.approvals.includes(currentUser)) {
          const newApprovals = [...request.approvals, currentUser];
          const vault = vaults.find((v: Vault) => v.id === request.vaultId);
          
          const transaction: Transaction = {
            id: Date.now().toString(),
            vaultId: request.vaultId,
            type: 'approval',
            from: currentUser,
            withdrawalRequestId: requestId,
            timestamp: new Date(),
          };
          setTransactions((t: Transaction[]) => [...t, transaction]);

          // Check if we have enough approvals
          if (vault && newApprovals.length >= vault.signaturesRequired) {
            // Execute withdrawal
            setVaults((v: Vault[]) => 
              v.map((vault: Vault) => 
                vault.id === request.vaultId 
                  ? { ...vault, balance: vault.balance - request.amount }
                  : vault
              )
            );

            const completeTransaction: Transaction = {
              id: (Date.now() + 1).toString(),
              vaultId: request.vaultId,
              type: 'withdrawal_complete',
              amount: request.amount,
              withdrawalRequestId: requestId,
              timestamp: new Date(),
            };
            setTransactions((t: Transaction[]) => [...t, completeTransaction]);

            toast({
              title: "Withdrawal Approved",
              description: `${request.amount} tokens have been withdrawn from the vault.`,
            });

            return { ...request, approvals: newApprovals, status: 'approved' as const };
          }

          toast({
            title: "Request Approved",
            description: `You have approved the withdrawal request.`,
          });

          return { ...request, approvals: newApprovals };
        }
        return request;
      })
    );
  };

  const rejectRequest = (requestId: string) => {
    setWithdrawalRequests((prev: WithdrawalRequest[]) => 
      prev.map((request: WithdrawalRequest) => {
        if (request.id === requestId && !request.rejections.includes(currentUser)) {
          const newRejections = [...request.rejections, currentUser];
          
          const transaction: Transaction = {
            id: Date.now().toString(),
            vaultId: request.vaultId,
            type: 'rejection',
            from: currentUser,
            withdrawalRequestId: requestId,
            timestamp: new Date(),
          };
          setTransactions((t: Transaction[]) => [...t, transaction]);

          toast({
            title: "Request Rejected",
            description: `You have rejected the withdrawal request.`,
            variant: "destructive",
          });

          return { 
            ...request, 
            rejections: newRejections, 
            status: 'rejected' as const 
          };
        }
        return request;
      })
    );
  };

  const getVaultById = (id: string) => vaults.find((vault: Vault) => vault.id === id);

  const getRequestsForVault = (vaultId: string) =>
    withdrawalRequests.filter((request: WithdrawalRequest) => request.vaultId === vaultId);

  const getTransactionsForVault = (vaultId: string) =>
    transactions.filter((transaction: Transaction) => transaction.vaultId === vaultId);  return (
    <VaultContext.Provider value={{
      vaults,
      withdrawalRequests,
      transactions,
      currentUser,
      availableAccounts,
      isLoading,
      setCurrentUser,
      createVault,
      refreshVaults,
      deposit,
      requestWithdrawal,
      approveRequest,
      rejectRequest,
      getVaultById,
      getRequestsForVault,
      getTransactionsForVault,
      getTransactionHistory,
      getVaultResourceAccount,
    }}>
      {children}
    </VaultContext.Provider>
  );
};