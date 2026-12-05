import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const accounts = process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [];

/**
 * Redes de KiiChain (capa EVM sobre Cosmos SDK).
 *  - Testnet Oro: Cosmos chain-id oro_1336-1  → EVM chainId 1336
 *  - Mainnet:     Cosmos chain-id kiichain_1783-1 → EVM chainId 1783
 * Verifica siempre los valores en docs/KIICHAIN.md antes de desplegar.
 */
const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 999 },
      viaIR: true,
      evmVersion: "paris", // conservador para compatibilidad con Cosmos EVM
    },
  },
  networks: {
    hardhat: {},
    kiiTestnet: {
      url: process.env.KII_TESTNET_RPC || "https://json-rpc.uno.sentry.testnet.v3.kiivalidator.com/",
      chainId: 1336,
      accounts,
    },
    kiiMainnet: {
      url: process.env.KII_MAINNET_RPC || "https://json-rpc.kiivalidator.com",
      chainId: 1783,
      accounts,
    },
  },
  mocha: { timeout: 120000 },
};

export default config;
