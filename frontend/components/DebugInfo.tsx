import { useVault } from '@/context/VaultContext';
import { MODULE_ADDRESS, NETWORK } from '../constants';
import { testContract } from '../testContract';

const DebugInfo = () => {
  const { vaults, currentUser, isLoading, refreshVaults } = useVault();

  return (
    <div className="fixed bottom-4 right-4 bg-black/80 text-white p-4 rounded-lg text-xs max-w-md z-50 max-h-96 overflow-y-auto">
      <h4 className="font-bold mb-2">Debug Info</h4>
      <div className="space-y-1">
        <div>Network: {NETWORK}</div>
        <div>Module Address: {MODULE_ADDRESS}</div>
        <div>Current User: {currentUser || 'Not connected'}</div>
        <div>Loading: {isLoading ? 'Yes' : 'No'}</div>
        <div>Vaults Count: {vaults.length}</div>
        {vaults.length > 0 && (
          <div className="mt-2">
            <div className="font-semibold">Vaults:</div>
            {vaults.map((vault, index) => (
              <div key={vault.id} className="ml-2">
                {index + 1}. {vault.name} (ID: {vault.id}, Balance: {vault.balance})
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 space-x-2">
          <button 
            onClick={() => testContract()} 
            className="bg-blue-600 px-2 py-1 rounded text-xs"
          >
            Test Contract
          </button>
          <button 
            onClick={() => refreshVaults()} 
            className="bg-green-600 px-2 py-1 rounded text-xs"
          >
            Refresh Vaults
          </button>
        </div>
      </div>
    </div>
  );
};

export default DebugInfo;