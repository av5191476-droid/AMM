# AGENTS.md — KiiSwap (raíz)

Instrucciones para cualquier agente de IA (Claude Code, Codex, Cursor, etc.) que trabaje en este repositorio.

## Qué es
KiiSwap: AMM de producto constante (x·y=k, comisión 0,30 %) para la capa EVM de **KiiChain** (Cosmos SDK + EVM), con dApp web y agentes especializados por carpeta.

## Mapa de carpetas → agente dueño
| Ruta | Agente (`.claude/agents/`) | Instrucciones locales |
|---|---|---|
| todo el repo / tareas multicarpeta | `kiichain-architect` | este archivo |
| `contracts/contracts/` | `solidity-amm-engineer` · revisión: `smart-contract-auditor` | `contracts/AGENTS.md` |
| `contracts/test/`, `frontend/test/` | `test-engineer` | `contracts/AGENTS.md`, `frontend/AGENTS.md` |
| `contracts/scripts/`, `hardhat.config.ts`, `deployments/` | `deploy-ops` | `contracts/AGENTS.md` |
| `frontend/` | `frontend-dapp-engineer` | `frontend/AGENTS.md` |
| `integrations/` (futuro: KiiChain Pay) | `kiichain-pay-integrator` | crear `integrations/AGENTS.md` |
| `README.md`, `docs/`, `AGENTS.md`, `.claude/` | `docs-keeper` | `docs/AGENTS.md` |

## Comandos
```bash
cd contracts && npm install && npx hardhat test     # contratos
cd frontend && npm test && npm run dev               # dApp en http://localhost:5173
cd contracts && npm run deploy:testnet               # Testnet Oro (chainId 1336)
```

## Reglas globales
1. Parámetros de red solo desde `docs/KIICHAIN.md`; no inventes chain IDs ni RPC.
2. Paridad obligatoria: `contracts/contracts/libraries/KiiSwapLibrary.sol` ⇔ `frontend/src/amm-math.js`.
3. Nada se da por terminado sin `npx hardhat test` y `npm test` en verde.
4. Nunca commitear `.env` ni claves privadas. Nunca desplegar en mainnet sin confirmación explícita del usuario y auditoría.
5. Español en docs, comentarios y mensajes de UI.
