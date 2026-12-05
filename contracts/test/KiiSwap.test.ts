import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const e18 = (n: string | number) => ethers.parseEther(String(n));

async function deadline() {
  return (await time.latest()) + 600;
}

// Réplica en TS de KiiSwapLibrary.getAmountOut (0,30 %)
function getAmountOut(amountIn: bigint, rIn: bigint, rOut: bigint) {
  const inWithFee = amountIn * 9970n;
  return (inWithFee * rOut) / (rIn * 10000n + inWithFee);
}

describe("KiiSwap AMM", () => {
  async function fixture() {
    const [owner, alice, bob, treasury] = await ethers.getSigners();
    const WKII = await ethers.deployContract("WKII");
    const factory = await ethers.deployContract("KiiSwapFactory", [owner.address]);
    const router = await ethers.deployContract("KiiSwapRouter", [await factory.getAddress(), await WKII.getAddress()]);
    const tokenA = await ethers.deployContract("MockERC20", ["Peso Colombiano Stable", "COPS", 18]);
    const tokenB = await ethers.deployContract("MockERC20", ["USD Stable", "USDS", 18]);

    for (const u of [owner, alice, bob]) {
      await tokenA.mint(u.address, e18(1_000_000));
      await tokenB.mint(u.address, e18(1_000_000));
      await tokenA.connect(u).approve(await router.getAddress(), ethers.MaxUint256);
      await tokenB.connect(u).approve(await router.getAddress(), ethers.MaxUint256);
    }
    return { owner, alice, bob, treasury, WKII, factory, router, tokenA, tokenB };
  }

  async function withPool() {
    const f = await fixture();
    const { router, tokenA, tokenB, owner } = f;
    await router.addLiquidity(
      await tokenA.getAddress(), await tokenB.getAddress(),
      e18(4000), e18(1000), 0, 0, owner.address, await deadline()
    );
    const pairAddr = await f.factory.getPair(await tokenA.getAddress(), await tokenB.getAddress());
    const pair = await ethers.getContractAt("KiiSwapPair", pairAddr);
    return { ...f, pair };
  }

  describe("Factory", () => {
    it("crea un par ordenado y lo registra en ambos sentidos", async () => {
      const { factory, tokenA, tokenB } = await fixture();
      const a = await tokenA.getAddress();
      const b = await tokenB.getAddress();
      await expect(factory.createPair(a, b)).to.emit(factory, "PairCreated");
      const pair = await factory.getPair(a, b);
      expect(pair).to.equal(await factory.getPair(b, a));
      expect(await factory.allPairsLength()).to.equal(1n);
      await expect(factory.createPair(b, a)).to.be.revertedWith("KiiSwap: PAIR_EXISTS");
    });

    it("rechaza tokens idénticos y dirección cero", async () => {
      const { factory, tokenA } = await fixture();
      const a = await tokenA.getAddress();
      await expect(factory.createPair(a, a)).to.be.revertedWith("KiiSwap: IDENTICAL_ADDRESSES");
      await expect(factory.createPair(a, ethers.ZeroAddress)).to.be.revertedWith("KiiSwap: ZERO_ADDRESS");
    });

    it("solo feeToSetter cambia feeTo", async () => {
      const { factory, alice, treasury } = await fixture();
      await expect(factory.connect(alice).setFeeTo(treasury.address)).to.be.revertedWith("KiiSwap: FORBIDDEN");
      await factory.setFeeTo(treasury.address);
      expect(await factory.feeTo()).to.equal(treasury.address);
    });
  });

  describe("Liquidez", () => {
    it("primer depósito: LP = sqrt(x*y) - MINIMUM_LIQUIDITY", async () => {
      const { pair, owner } = await withPool();
      // sqrt(4000e18 * 1000e18) = 2000e18
      expect(await pair.balanceOf(owner.address)).to.equal(e18(2000) - 1000n);
      expect(await pair.totalSupply()).to.equal(e18(2000));
    });

    it("depósitos posteriores respetan la proporción del pool", async () => {
      const { router, tokenA, tokenB, alice, pair } = await withPool();
      const [r0, r1] = await pair.getReserves();
      await router.connect(alice).addLiquidity(
        await tokenA.getAddress(), await tokenB.getAddress(),
        e18(400), e18(500), 0, 0, alice.address, await deadline()
      );
      const [n0, n1] = await pair.getReserves();
      // la proporción se mantiene (4:1)
      expect(n0 * r1).to.equal(n1 * r0);
      expect(await pair.balanceOf(alice.address)).to.equal(e18(200));
    });

    it("retirar liquidez devuelve tokens proporcionales", async () => {
      const { router, tokenA, tokenB, owner, pair } = await withPool();
      const lp = await pair.balanceOf(owner.address);
      await pair.approve(await router.getAddress(), lp);
      const beforeA = await tokenA.balanceOf(owner.address);
      await router.removeLiquidity(
        await tokenA.getAddress(), await tokenB.getAddress(), lp, 0, 0, owner.address, await deadline()
      );
      expect(await pair.balanceOf(owner.address)).to.equal(0n);
      expect((await tokenA.balanceOf(owner.address)) - beforeA).to.be.closeTo(e18(4000), 10_000n);
    });

    it("respeta el slippage mínimo", async () => {
      const { router, tokenA, tokenB, alice } = await withPool();
      await expect(
        router.connect(alice).addLiquidity(
          await tokenA.getAddress(), await tokenB.getAddress(),
          e18(400), e18(500), 0, e18(101), alice.address, await deadline()
        )
      ).to.be.revertedWith("KiiSwapRouter: INSUFFICIENT_B_AMOUNT");
    });
  });

  describe("Swaps", () => {
    it("swapExactTokensForTokens coincide con la fórmula", async () => {
      const { router, tokenA, tokenB, bob } = await withPool();
      const path = [await tokenA.getAddress(), await tokenB.getAddress()];
      const amountIn = e18(100);
      const expected = getAmountOut(amountIn, e18(4000), e18(1000));
      const before = await tokenB.balanceOf(bob.address);
      await router.connect(bob).swapExactTokensForTokens(amountIn, expected, path, bob.address, await deadline());
      expect((await tokenB.balanceOf(bob.address)) - before).to.equal(expected);
    });

    it("revierte si el output es menor que amountOutMin", async () => {
      const { router, tokenA, tokenB, bob } = await withPool();
      const path = [await tokenA.getAddress(), await tokenB.getAddress()];
      const expected = getAmountOut(e18(100), e18(4000), e18(1000));
      await expect(
        router.connect(bob).swapExactTokensForTokens(e18(100), expected + 1n, path, bob.address, await deadline())
      ).to.be.revertedWith("KiiSwapRouter: INSUFFICIENT_OUTPUT_AMOUNT");
    });

    it("swapTokensForExactTokens entrega exactamente amountOut", async () => {
      const { router, tokenA, tokenB, bob } = await withPool();
      const path = [await tokenA.getAddress(), await tokenB.getAddress()];
      const before = await tokenB.balanceOf(bob.address);
      await router.connect(bob).swapTokensForExactTokens(e18(10), e18(100), path, bob.address, await deadline());
      expect((await tokenB.balanceOf(bob.address)) - before).to.equal(e18(10));
    });

    it("k nunca disminuye tras un swap", async () => {
      const { router, tokenA, tokenB, bob, pair } = await withPool();
      const [r0, r1] = await pair.getReserves();
      const path = [await tokenB.getAddress(), await tokenA.getAddress()];
      await router.connect(bob).swapExactTokensForTokens(e18(37), 0, path, bob.address, await deadline());
      const [n0, n1] = await pair.getReserves();
      expect(n0 * n1).to.be.gte(r0 * r1);
    });

    it("revierte con deadline vencido", async () => {
      const { router, tokenA, tokenB, bob } = await withPool();
      const path = [await tokenA.getAddress(), await tokenB.getAddress()];
      const past = (await time.latest()) - 1;
      await expect(
        router.connect(bob).swapExactTokensForTokens(e18(1), 0, path, bob.address, past)
      ).to.be.revertedWith("KiiSwapRouter: EXPIRED");
    });
  });

  describe("KII nativo (WKII)", () => {
    it("add/remove liquidez y swaps con KII nativo", async () => {
      const { router, tokenA, WKII, alice } = await fixture();
      const a = await tokenA.getAddress();
      const w = await WKII.getAddress();

      await router.connect(alice).addLiquidityKII(a, e18(1000), 0, 0, alice.address, await deadline(), {
        value: e18(10),
      });

      // KII -> token
      const before = await tokenA.balanceOf(alice.address);
      await router.connect(alice).swapExactKIIForTokens(0, [w, a], alice.address, await deadline(), { value: e18(1) });
      expect(await tokenA.balanceOf(alice.address)).to.be.gt(before);

      // token -> KII
      const kiiBefore = await ethers.provider.getBalance(alice.address);
      await router.connect(alice).swapExactTokensForKII(e18(50), 0, [a, w], alice.address, await deadline());
      expect(await ethers.provider.getBalance(alice.address)).to.be.gt(kiiBefore - e18("0.01"));

      // retirar
      const factory = await ethers.getContractAt("KiiSwapFactory", await router.factory());
      const pair = await ethers.getContractAt("KiiSwapPair", await factory.getPair(a, w));
      const lp = await pair.balanceOf(alice.address);
      await pair.connect(alice).approve(await router.getAddress(), lp);
      await router.connect(alice).removeLiquidityKII(a, lp, 0, 0, alice.address, await deadline());
      expect(await pair.balanceOf(alice.address)).to.equal(0n);
    });

    it("el router rechaza KII enviado directamente", async () => {
      const { router, alice } = await fixture();
      await expect(
        alice.sendTransaction({ to: await router.getAddress(), value: 1n })
      ).to.be.revertedWith("KiiSwapRouter: ONLY_WKII");
    });
  });

  describe("Comisión de protocolo", () => {
    it("acuña LP a feeTo cuando k crece", async () => {
      const f = await fixture();
      const { factory, router, tokenA, tokenB, owner, bob, treasury } = f;
      await factory.setFeeTo(treasury.address);
      const a = await tokenA.getAddress();
      const b = await tokenB.getAddress();
      await router.addLiquidity(a, b, e18(4000), e18(1000), 0, 0, owner.address, await deadline());
      for (let i = 0; i < 5; i++) {
        await router.connect(bob).swapExactTokensForTokens(e18(200), 0, [a, b], bob.address, await deadline());
        await router.connect(bob).swapExactTokensForTokens(e18(50), 0, [b, a], bob.address, await deadline());
      }
      // un evento de liquidez dispara _mintFee
      await router.addLiquidity(a, b, e18(4), e18(4), 0, 0, owner.address, await deadline());
      const pair = await ethers.getContractAt("KiiSwapPair", await factory.getPair(a, b));
      expect(await pair.balanceOf(treasury.address)).to.be.gt(0n);
    });
  });
});
