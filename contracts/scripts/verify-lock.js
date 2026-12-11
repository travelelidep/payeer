#!/usr/bin/env node
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const hre = require("hardhat");

async function main() {
  const address = process.env.LOCK_ADDRESS || "0xa89fdb4c8517e9cf2f308ec75d4918446528bf07";
  const lpToken = process.env.LP_TOKEN || "0x73A4961eFcEFc266879d865692e24E2287670bda";
  const beneficiary = process.env.BENEFICIARY || "0xb8AE095350e8B141204b4bD61894be08EFed54fc";
  const unlockTime = BigInt(process.env.LOCK_UNLOCK_TIME || "1828483200");

  console.log("Verificando LiquidityLock", address);
  console.log("Argumentos:", [lpToken, beneficiary, unlockTime.toString()]);
  try {
    await hre.run("verify:verify", {
      address,
      constructorArguments: [lpToken, beneficiary, unlockTime],
    });
    console.log("LiquidityLock verificado.");
  } catch (error) {
    if (String(error.message).toLowerCase().includes("already verified")) {
      console.log("El LiquidityLock ya está verificado.");
      return;
    }
    throw error;
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
