# Arquitectura de KiiSwap

```
Usuario ──► frontend (ethers v6) ──► KiiSwapRouter ──► KiiSwapPair (x·y=k) ◄── KiiSwapFactory
                                         │                    ▲
                                         └── WKII (KII nativo ⇄ ERC20)
```

## Contratos
| Contrato | Función |
|---|---|
| `KiiSwapFactory` | Crea un par por combinación de tokens (CREATE2, salt = token0‖token1). Gestiona `feeTo` / `feeToSetter`. |
| `KiiSwapPair` | Reservas `uint112`, LP ERC20, comisión 0,30 %, oráculo TWAP (`price0/1CumulativeLast`), flash swaps, `skim`/`sync`. Si `feeTo` ≠ 0, el protocolo recibe 1/6 del crecimiento de √k. |
| `KiiSwapRouter` | `addLiquidity[KII]`, `removeLiquidity[KII]`, `swapExactTokensForTokens`, `swapTokensForExactTokens`, `swapExactKIIForTokens`, `swapExactTokensForKII`, `swapKIIForExactTokens`, lecturas `getAmountsOut/In`. Todas con `deadline` y mínimos. |
| `WKII` | Wrapped KII estilo WETH9. |
| `KiiSwapLibrary` | `getAmountOut = (in·9970·rOut) / (rIn·10000 + in·9970)`; `getAmountIn` redondea +1; `pairFor` vía `factory.getPair`. |

## Flujos
1. **Añadir liquidez**: Router calcula proporción óptima → transfiere tokens al Pair → `Pair.mint`. Primer depósito: LP = √(x·y) − 1000 (1000 quemados a `0xdead`).
2. **Swap**: Router calcula `amounts` por la ruta → transfiere input al primer Pair → `Pair.swap` encadenado. El Pair verifica K ajustado por comisión.
3. **Retirar**: LP al Pair → `Pair.burn` → tokens proporcionales.
4. **KII nativo**: Router envuelve/desenvuelve con WKII. La dApp también ofrece wrap/unwrap directo.

## Invariante de paridad
`frontend/src/amm-math.js` replica `KiiSwapLibrary.sol` en BigInt; la dApp cotiza localmente con las reservas leídas on-chain. Los tests de ambos lados usan la misma fórmula.

## Limitaciones conocidas
- Sin soporte de tokens fee-on-transfer / rebasing.
- Rutas de máximo 2 saltos en la dApp (directo o vía WKII).
- La dApp lee hasta 200 pares; para más, añadir un indexador (subgraph o similar).
- Código no auditado: pásalo por `smart-contract-auditor` y por una auditoría externa antes de mainnet.
