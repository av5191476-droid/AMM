# Parámetros de KiiChain usados por KiiSwap

Fuente única de verdad para redes. Comprueba cada valor en la documentación oficial antes de desplegar en producción.

| Parámetro | Testnet Oro | Mainnet |
|---|---|---|
| Cosmos chain-id | `oro_1336-1` | `kiichain_1783-1` |
| EVM chainId | `1336` (derivado del chain-id Cosmos; **verificar con `eth_chainId`**) | `1783` |
| JSON-RPC (EVM) | `https://json-rpc.uno.sentry.testnet.v3.kiivalidator.com/` · `https://json-rpc.dos.sentry.testnet.v3.kiivalidator.com/` | `https://json-rpc.kiivalidator.com` |
| Otros | RPC `https://rpc.uno.sentry.testnet.v3.kiivalidator.com`, LCD `https://lcd.uno.sentry.testnet.v3.kiivalidator.com` | RPC `https://rpc.kiivalidator.com`, LCD `https://lcd.kiivalidator.com`, WS `wss://ws.kiivalidator.com/websocket` |
| Token nativo | KII, denom `akii`, 18 decimales | KII, denom `akii` |
| Gas mínimo | `1000000000akii` (1 gwei) | — |
| Explorer | `https://explorer.kiichain.io/` (comprueba el formato de URL de tx) | — |
| Faucet | Explorer App o Discord de KiiChain | — |

## Comprobación rápida
```bash
curl -s -X POST -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' \
  https://json-rpc.uno.sentry.testnet.v3.kiivalidator.com/
# 0x538 = 1336
```

## Notas de compatibilidad
- KiiChain es Cosmos SDK con módulo EVM (ERC20, FeeMarket, VM) además de CosmWasm, TokenFactory e IBC. KiiSwap solo usa la capa EVM.
- Tokens creados con TokenFactory o llegados por IBC necesitan su representación ERC20 (módulo ERC20) para operar en los pools.
- Wallets: MetaMask, Keplr y Bybit Wallet (según la guía "Get a Wallet").
- `evmVersion: paris` se usa por prudencia; súbelo solo tras verificar soporte de opcodes nuevos.

## Enlaces
- Developer Hub: https://docs.kiiglobal.io/docs/build-on-kiichain/developer-hub
- Testnet Oro: https://docs.kiiglobal.io/docs/build-on-kiichain/testnet-oro
- Mainnet: https://docs.kiiglobal.io/docs/build-on-kiichain/kiichain-mainnet
- Endpoints EVM: https://docs.kiiglobal.io/docs/build-on-kiichain/endpoints-evm
- KiiChain Pay: https://docs.kiiglobal.io/docs/kiichain-pay/introduction
- Repos de redes: https://github.com/KiiChain/testnets · https://github.com/KiiChain/mainnets
