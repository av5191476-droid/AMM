# KiiSwap — AMM para KiiChain

AMM de producto constante (x·y=k, comisión 0,30 %) para la capa EVM de **KiiChain**, con dApp web y agentes de IA especializados por carpeta.

```
kiiswap-amm/
├── AGENTS.md / CLAUDE.md        instrucciones para agentes (raíz)
├── .claude/agents/              8 subagentes: architect, solidity, auditor, tests, frontend, deploy, KiiChain Pay, docs
├── contracts/                   Hardhat: Factory, Pair, Router, WKII, tests, scripts de despliegue
├── frontend/                    dApp sin build (swap, liquidez, pools) + tests de matemática
└── docs/                        parámetros de KiiChain y arquitectura
```

## Inicio rápido

### 1. Contratos (local)
```bash
cd contracts
npm install
npx hardhat test
```

### 2. Desplegar en Testnet Oro
```bash
cp .env.example .env            # pon tu PRIVATE_KEY (cuenta con KII de faucet)
npm run deploy:testnet          # escribe deployments/kiiTestnet.json y frontend/src/deployments.js
npm run seed:testnet            # opcional: tokens tCOP/tUSD y pools de prueba
```
Añade las direcciones de `tCOP`/`tUSD` a `frontend/src/config.js` → `DEFAULT_TOKENS[1336]` (la dApp también descubre tokens de los pools existentes automáticamente).

### 3. dApp
```bash
cd frontend
npm test
npm run dev                     # http://localhost:5173
```
Conecta MetaMask / Keplr / Bybit Wallet; la dApp añade la red KiiChain a la wallet si no existe.

Para probar en local: `npx hardhat node` en `contracts/`, `npx hardhat run scripts/deploy.ts --network localhost` y elige "Hardhat local" en la dApp.

## Agentes
Con Claude Code, los subagentes de `.claude/agents/` se cargan solos. Pide tareas normalmente o invoca `kiichain-architect` para trabajos multicarpeta; cada carpeta tiene su `AGENTS.md`, que también leen Codex, Cursor y otras herramientas.

## Seguridad
Código no auditado. Antes de mainnet: informe de `smart-contract-auditor`, auditoría externa, `feeToSetter` en multisig.

Ver `docs/KIICHAIN.md` y `docs/ARCHITECTURE.md`.
