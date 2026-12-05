import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getAmountOut, getAmountIn, quote, minWithSlippage, maxWithSlippage,
  priceImpactBps, estimateLiquidity, sqrt,
} from "../src/amm-math.js";

const e18 = (n) => BigInt(n) * 10n ** 18n;

test("getAmountOut aplica 0,30 % y respeta x*y=k", () => {
  const rIn = e18(4000), rOut = e18(1000), amountIn = e18(100);
  const out = getAmountOut(amountIn, rIn, rOut);
  // valor de referencia: 100*0.997*1000/(4000+99.7) = 24.3188...
  assert.equal(out / 10n ** 14n, 243188n);
  // k no decrece
  assert.ok((rIn + amountIn) * (rOut - out) >= rIn * rOut);
});

test("getAmountIn es inverso (redondeando a favor del pool)", () => {
  const rIn = e18(4000), rOut = e18(1000), want = e18(10);
  const need = getAmountIn(want, rIn, rOut);
  assert.ok(getAmountOut(need, rIn, rOut) >= want);
  assert.ok(getAmountOut(need - 2n, rIn, rOut) < want);
});

test("quote proporcional", () => {
  assert.equal(quote(e18(400), e18(4000), e18(1000)), e18(100));
});

test("slippage", () => {
  assert.equal(minWithSlippage(10000n, 50), 9950n);
  assert.equal(maxWithSlippage(10000n, 50), 10050n);
});

test("price impact crece con el tamaño", () => {
  const small = priceImpactBps(e18(1), e18(4000), e18(1000));
  const big = priceImpactBps(e18(1000), e18(4000), e18(1000));
  assert.ok(small < 5n);
  assert.ok(big > 1500n && big < 2500n); // ~20 %
});

test("estimateLiquidity primer depósito y posteriores", () => {
  assert.equal(estimateLiquidity(e18(4000), e18(1000), 0n, 0n, 0n), e18(2000) - 1000n);
  assert.equal(estimateLiquidity(e18(400), e18(100), e18(4000), e18(1000), e18(2000)), e18(200));
});

test("sqrt", () => {
  for (const n of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, 10n ** 36n]) {
    const r = sqrt(n);
    assert.ok(r * r <= n && (r + 1n) * (r + 1n) > n);
  }
});

test("errores en entradas inválidas", () => {
  assert.throws(() => getAmountOut(0n, 1n, 1n));
  assert.throws(() => getAmountOut(1n, 0n, 1n));
  assert.throws(() => getAmountIn(5n, 10n, 5n));
});
