#!/usr/bin/env node
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const hre = require("hardhat");

async function main() {
  const lpToken = process.env.LP_TOKEN || "0x73A4961eFcEFc266879d865692e24E2287670bda";
  const beneficiary = process.env.BENEFICIARY || "0xb8AE095350e8B141204b4bD61894be08EFed54fc";
  const unlockDate = process.env.UNLOCK_DATE || "2027-12-11T00:00:00Z";
  const unlockTime = Math.floor(new Date(unlockDate).getTime() / 1000);
  if (!Number.isFinite(unlockTime) || unlockTime <= Math.floor(Date.now() / 1000)) {
    throw new Error("UNLOCK_DATE inválida o en el pasado");
  }

  const [deployer] = await hre.ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("LP token:", lpToken);
  console.log("Beneficiary:", beneficiary);
  console.log("Unlock:", new Date(unlockTime * 1000).toISOString());

  const Lock = await hre.ethers.getContractFactory("LiquidityLock");
  const lock = await Lock.deploy(lpToken, beneficiary, unlockTime);
  await lock.waitForDeployment();
  const lockAddress = await lock.getAddress();
  console.log("LiquidityLock:", lockAddress);

  const lp = new hre.ethers.Contract(
    lpToken,
    [
      "function balanceOf(address) view returns (uint256)",
      "function approve(address,uint256) returns (bool)",
    ],
    deployer
  );
  const balance = await lp.balanceOf(deployer.address);
  const amount =
    process.env.LP_AMOUNT && process.env.LP_AMOUNT.toLowerCase() !== "max"
      ? hre.ethers.parseEther(process.env.LP_AMOUNT)
      : balance;
  console.log("LP en wallet:", hre.ethers.formatEther(balance));
  console.log("A bloquear:", hre.ethers.formatEther(amount));

  if (process.env.DRY_RUN !== "false") {
    console.log("DRY_RUN=true: contrato desplegado, pero no se aprobó ni bloqueó.");
    console.log("Para bloquear: DRY_RUN=false npx hardhat run scripts/deploy-lock.js --network polygon");
    return;
  }

  const approveTx = await lp.approve(lockAddress, amount);
  console.log("approve:", approveTx.hash);
  await approveTx.wait();

  const lockTx = await lock.lock(amount);
  console.log("lock:", lockTx.hash);
  await lockTx.wait();
  console.log("LP bloqueados. Guarda esta dirección y los hashes como prueba.");
  console.log("Lock:", lockAddress);
  console.log("Unlock:", new Date(unlockTime * 1000).toISOString());
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
