import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

/**
 * Despliega WKII (opcional), Factory y Router en la red elegida y escribe:
 *   - contracts/deployments/<network>.json
 *   - frontend/src/deployments.js  (consumido por la dApp)
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log(`Red: ${network.name} (chainId ${chainId})`);
  console.log(`Deployer: ${deployer.address} — saldo ${ethers.formatEther(balance)} KII`);
  if (balance === 0n && network.name !== "hardhat") {
    throw new Error("La cuenta no tiene KII para gas. En Testnet Oro usa el faucet del Explorer o Discord.");
  }

  let wkiiAddress = process.env.WKII_ADDRESS;
  if (!wkiiAddress) {
    const wkii = await ethers.deployContract("WKII");
    await wkii.waitForDeployment();
    wkiiAddress = await wkii.getAddress();
    console.log(`WKII desplegado: ${wkiiAddress}`);
  } else {
    console.log(`WKII existente: ${wkiiAddress}`);
  }

  const factory = await ethers.deployContract("KiiSwapFactory", [deployer.address]);
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log(`KiiSwapFactory: ${factoryAddress}`);

  const router = await ethers.deployContract("KiiSwapRouter", [factoryAddress, wkiiAddress]);
  await router.waitForDeployment();
  const routerAddress = await router.getAddress();
  console.log(`KiiSwapRouter: ${routerAddress}`);

  if (process.env.FEE_TO) {
    await (await factory.setFeeTo(process.env.FEE_TO)).wait();
    console.log(`feeTo = ${process.env.FEE_TO}`);
  }

  const record = {
    network: network.name,
    chainId: Number(chainId),
    deployer: deployer.address,
    WKII: wkiiAddress,
    factory: factoryAddress,
    router: routerAddress,
    deployedAt: new Date().toISOString(),
  };

  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${network.name}.json`), JSON.stringify(record, null, 2));

  // Fusiona con despliegues previos para el frontend
  const feFile = path.join(__dirname, "..", "..", "frontend", "src", "deployments.js");
  let all: Record<string, unknown> = {};
  if (fs.existsSync(feFile)) {
    const m = fs.readFileSync(feFile, "utf8").match(/export const DEPLOYMENTS = (\{[\s\S]*\});/);
    if (m) all = JSON.parse(m[1]);
  }
  all[String(chainId)] = record;
  fs.writeFileSync(
    feFile,
    `// Archivo generado por contracts/scripts/deploy.ts — no editar a mano.\nexport const DEPLOYMENTS = ${JSON.stringify(all, null, 2)};\n`
  );
  console.log(`Direcciones guardadas en deployments/${network.name}.json y frontend/src/deployments.js`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
