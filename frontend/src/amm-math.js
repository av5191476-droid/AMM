// Matemática del AMM en BigInt. Debe coincidir 1:1 con contracts/libraries/KiiSwapLibrary.sol.
export const FEE_BPS = 30n;
export const BPS = 10000n;

export function getAmountOut(amountIn, reserveIn, reserveOut) {
  if (amountIn <= 0n) throw new Error("INSUFFICIENT_INPUT_AMOUNT");
  if (reserveIn <= 0n || reserveOut <= 0n) throw new Error("INSUFFICIENT_LIQUIDITY");
  const inWithFee = amountIn * (BPS - FEE_BPS);
  return (inWithFee * reserveOut) / (reserveIn * BPS + inWithFee);
}

export function getAmountIn(amountOut, reserveIn, reserveOut) {
  if (amountOut <= 0n) throw new Error("INSUFFICIENT_OUTPUT_AMOUNT");
  if (reserveIn <= 0n || reserveOut <= amountOut) throw new Error("INSUFFICIENT_LIQUIDITY");
  return (reserveIn * amountOut * BPS) / ((reserveOut - amountOut) * (BPS - FEE_BPS)) + 1n;
}

export function quote(amountA, reserveA, reserveB) {
  if (amountA <= 0n) throw new Error("INSUFFICIENT_AMOUNT");
  if (reserveA <= 0n || reserveB <= 0n) throw new Error("INSUFFICIENT_LIQUIDITY");
  return (amountA * reserveB) / reserveA;
}

/** Aplica tolerancia de slippage (en bps) a la baja: amount * (1 - s). */
export function minWithSlippage(amount, slippageBps) {
  return (amount * (BPS - BigInt(slippageBps))) / BPS;
}

/** Aplica tolerancia de slippage (en bps) al alza: amount * (1 + s). */
export function maxWithSlippage(amount, slippageBps) {
  return (amount * (BPS + BigInt(slippageBps))) / BPS;
}

/**
 * Impacto de precio en bps de un swap exact-in de un solo salto
 * (excluye la comisión): 1 - (precio de ejecución / precio spot).
 */
export function priceImpactBps(amountIn, reserveIn, reserveOut) {
  const out = getAmountOut(amountIn, reserveIn, reserveOut);
  // salida a precio spot, tras comisión (sin movimiento de la curva)
  const spotOut = (amountIn * reserveOut * (BPS - FEE_BPS)) / (reserveIn * BPS);
  if (spotOut === 0n) return 0n;
  return ((spotOut - out) * BPS) / spotOut;
}

/** Calcula los LP que se acuñarían (estimación, sin protocol fee). */
export function estimateLiquidity(amountA, amountB, reserveA, reserveB, totalSupply) {
  if (totalSupply === 0n) {
    const root = sqrt(amountA * amountB);
    return root > 1000n ? root - 1000n : 0n;
  }
  const a = (amountA * totalSupply) / reserveA;
  const b = (amountB * totalSupply) / reserveB;
  return a < b ? a : b;
}

export function sqrt(y) {
  if (y < 0n) throw new Error("negative");
  if (y < 4n) return y === 0n ? 0n : 1n;
  let z = y;
  let x = y / 2n + 1n;
  while (x < z) {
    z = x;
    x = (y / x + x) / 2n;
  }
  return z;
}
