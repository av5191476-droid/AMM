# AGENTS.md — frontend/

dApp sin paso de build: `index.html` + `styles.css` + módulos ES en `src/`, con ethers v6 cargado desde jsDelivr. Agente dueño: `frontend-dapp-engineer`. Pruebas (`test/`): `test-engineer`.

## Comandos
```bash
npm test        # node:test sobre src/amm-math.js
npm run dev     # sirve la carpeta en http://localhost:5173
```

## Archivos clave
- `src/config.js` — redes KiiChain y tokens por defecto (añade aquí tCOP/tUSD tras `seed:testnet`).
- `src/deployments.js` — generado por `contracts/scripts/deploy.ts`. No editar a mano.
- `src/amm-math.js` — espejo de `KiiSwapLibrary.sol`.
- `src/app.js` — UI: Swap (incluye wrap/unwrap KII⇄WKII y ruta vía WKII), Liquidez (añadir/retirar), Pools.

## Reglas
- Importes como `bigint`; slippage y deadline en toda transacción.
- No guardes claves ni API keys en el frontend (KiiChain Pay va en un backend en `integrations/`).
- Textos de UI en español.
