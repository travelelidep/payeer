#!/usr/bin/env node
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const hre = require("hardhat");
const { ethers } = require("ethers");

async function main() {
  const address = process.env.TOKEN_ADDRESS || "0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a";
  const owner = process.env.OWNER_ADDRESS || "0xb8AE095350e8B141204b4bD61894be08EFed54fc";
  const reportSigner = process.env.REPORT_SIGNER_ADDRESS || "0x7801162BD07A5f14a23ea7FCbF3AcE49077a46bF";
  const initialSupply = ethers.parseUnits(process.env.INITIAL_SUPPLY || "1000000", 18);
  const ownerAllocation = ethers.parseUnits(process.env.OWNER_ALLOCATION || "100000", 18);
  const halvingSeconds = BigInt(process.env.HALVING_SECONDS || "31536000");
  const rewardFactor = BigInt(process.env.REWARD_FACTOR || "1000000000000000");
  const annualMintCap = ethers.parseUnits(process.env.ANNUAL_MINT_CAP || "100000", 18);
  const maxRewardPerClaim = ethers.parseUnits(process.env.MAX_REWARD_PER_CLAIM || "1000", 18);
  const claimCooldown = BigInt(process.env.CLAIM_COOLDOWN_SECONDS || "3600");

  const constructorArguments = [
    owner,
    reportSigner,
    initialSupply,
    ownerAllocation,
    halvingSeconds,
    rewardFactor,
    annualMintCap,
    maxRewardPerClaim,
    claimCooldown,
  ];

  console.log("Verificando", address, "en", hre.network.name);
  console.log("Argumentos:", constructorArguments.map(String));
  try {
    await hre.run("verify:verify", { address, constructorArguments });
    console.log("Verificado en Polygonscan.");
  } catch (error) {
    if (String(error.message).toLowerCase().includes("already verified")) {
      console.log("El contrato ya está verificado.");
      return;
    }
    throw error;
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
