export const NETWORK = import.meta.env.VITE_APP_NETWORK ?? "testnet";

// Ensure proper address formatting
const rawAddress = import.meta.env.VITE_MODULE_PUBLISHER_ACCOUNT_ADDRESS;
export const MODULE_ADDRESS = rawAddress?.startsWith('0x') 
  ? rawAddress 
  : `0x${rawAddress}`;

export const APTOS_API_KEY = import.meta.env.VITE_APTOS_API_KEY;

// Debug logging
console.log('Environment Configuration:');
console.log('NETWORK:', NETWORK);
console.log('MODULE_ADDRESS:', MODULE_ADDRESS);
console.log('Raw Address:', rawAddress);
