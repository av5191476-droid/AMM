// Configuración de redes KiiChain para la dApp.
// Fuente: docs de KiiChain (ver docs/KIICHAIN.md). Verifica antes de producción.
export const NATIVE = "KII"; // marcador del token nativo (no es una dirección)

export const NETWORKS = {
  1336: {
    key: "kiiTestnet",
    name: "KiiChain Testnet Oro",
    cosmosChainId: "oro_1336-1",
    rpcUrls: [
      "https://json-rpc.uno.sentry.testnet.v3.kiivalidator.com/",
      "https://json-rpc.dos.sentry.testnet.v3.kiivalidator.com/",
    ],
    explorer: "https://explorer.kiichain.io",
    explorerTx: (hash) => `https://explorer.kiichain.io/tx/${hash}`,
    nativeCurrency: { name: "Kii", symbol: "KII", decimals: 18 },
    testnet: true,
  },
  1783: {
    key: "kiiMainnet",
    name: "KiiChain Mainnet",
    cosmosChainId: "kiichain_1783-1",
    rpcUrls: ["https://json-rpc.kiivalidator.com"],
    explorer: "https://explorer.kiichain.io",
    explorerTx: (hash) => `https://explorer.kiichain.io/tx/${hash}`,
    nativeCurrency: { name: "Kii", symbol: "KII", decimals: 18 },
    testnet: false,
  },
  31337: {
    key: "hardhat",
    name: "Hardhat local",
    rpcUrls: ["http://127.0.0.1:8545"],
    explorer: "",
    explorerTx: () => "",
    nativeCurrency: { name: "Kii", symbol: "KII", decimals: 18 },
    testnet: true,
  },
};

export const DEFAULT_CHAIN_ID = 1336;

// Tokens que se muestran por defecto en cada red (además de KII nativo y WKII).
// Rellena con los que cree scripts/seed-pool.ts o con stablecoins reales de KiiChain.
export const DEFAULT_TOKENS = {
  1336: [
    // { address: "0x...", symbol: "tCOP", decimals: 18 },
    // { address: "0x...", symbol: "tUSD", decimals: 18 },
  ],
  1783: [],
  31337: [],
};

export const DEFAULT_SLIPPAGE_BPS = 50; // 0,5 %
export const DEADLINE_MINUTES = 20;
