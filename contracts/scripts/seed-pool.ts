import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

/**
 * SOLO TESTNET: despliega dos tokens de prueba, los acuña y crea pools
 * TOKEN/TOKEN y TOKEN/KII para probar la dApp en Testnet Oro.
 */
async function main() {
  if (network.name === "kiiMainnet") throw new Error("seed-pool no debe ejecutarse en mainnet");

  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(file)) throw new Error(`Primero ejecuta deploy.ts en ${network.name}`);
  const dep = JSON.parse(fs.readFileSync(file, "utf8"));

  const [me] = await ethers.getSigners();
  const router = await ethers.getContractAt("KiiSwapRouter", dep.router);
  const deadline = Math.floor(Date.now() / 1000) + 1200;

  const cop = await ethers.deployContract("MockERC20", ["Test COP Stable", "tCOP", 18]);
  const usd = await ethers.deployContract("MockERC20", ["Test USD Stable", "tUSD", 18]);
  await Promise.all([cop.waitForDeployment(), usd.waitForDeployment()]);
  const copAddr = await cop.getAddress();
  const usdAddr = await usd.getAddress();

  for (const t of [cop, usd]) {
    await (await t.mint(me.address, ethers.parseEther("10000000"))).wait();
    await (await t.approve(dep.router, ethers.MaxUint256)).wait();
  }

  // 1 tUSD ≈ 4000 tCOP
  await (await router.addLiquidity(
    copAddr, usdAddr, ethers.parseEther("4000000"), ethers.parseEther("1000"), 0, 0, me.address, deadline
  )).wait();

  // tUSD / KII nativo (usa poco KII de testnet)
  await (await router.addLiquidityKII(
    usdAddr, ethers.parseEther("100"), 0, 0, me.address, deadline, { value: ethers.parseEther("10") }
  )).wait();

  dep.testTokens = { tCOP: copAddr, tUSD: usdAddr };
  fs.writeFileSync(file, JSON.stringify(dep, null, 2));
  console.log("Pools creados:", dep.testTokens);
  console.log("Añade estas direcciones a frontend/src/config.js (DEFAULT_TOKENS) para verlas en la dApp.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
