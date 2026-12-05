# AGENTS.md — contracts/

Proyecto Hardhat (TypeScript, ethers v6) con los contratos de KiiSwap.

| Subcarpeta | Contenido | Agente |
|---|---|---|
| `contracts/core/` | `KiiSwapFactory`, `KiiSwapPair`, `KiiSwapERC20` (LP) | `solidity-amm-engineer` |
| `contracts/periphery/` | `KiiSwapRouter`, `WKII` | `solidity-amm-engineer` |
| `contracts/libraries/`, `interfaces/` | matemática, transferencias seguras, interfaces | `solidity-amm-engineer` |
| `contracts/mocks/` | `MockERC20` (solo test/testnet) | `test-engineer` |
| `test/` | pruebas Hardhat | `test-engineer` |
| `scripts/` | `deploy.ts`, `seed-pool.ts` | `deploy-ops` |
| `deployments/` | direcciones por red (generado) | `deploy-ops` |

Toda modificación en `contracts/` pasa por `smart-contract-auditor` antes de mainnet.

## Comandos
```bash
npm install
npx hardhat compile
npx hardhat test
npm run deploy:testnet      # requiere .env con PRIVATE_KEY y KII de faucet
npm run seed:testnet        # tokens tCOP/tUSD + pools de prueba
```

## Reglas
- Solidity 0.8.24, `viaIR`, `evmVersion: paris`.
- Mensajes de revert con prefijo `KiiSwap:` / `KiiSwapRouter:` / `KiiSwapLibrary:`; los tests dependen de ellos.
- El Router no soporta tokens fee-on-transfer.
- Si cambias firmas públicas, actualiza `frontend/src/abis.js`.
