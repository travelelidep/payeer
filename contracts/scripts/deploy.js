const hre = require("hardhat");

async function main() {
  const USDT_POLYGON = "0xc2132D05D31c914a87C6611C10748AEb04B58e8F";
  const MERCHANT = "0x43f1a0cdf0D8214bbA53B21F942c9b4f56376d65";
  const FEE_BPS = 50; // 0.5%

  console.log("Deploying USDTPaymentGateway to Polygon...");
  console.log("USDT:", USDT_POLYGON);
  console.log("Merchant:", MERCHANT);
  console.log("Fee:", FEE_BPS, "bps (0.5%)");

  const USDTPaymentGateway = await hre.ethers.getContractFactory("USDTPaymentGateway");
  const gateway = await USDTPaymentGateway.deploy(USDT_POLYGON, MERCHANT, FEE_BPS);

  await gateway.waitForDeployment();
  const address = await gateway.getAddress();

  console.log("USDTPaymentGateway deployed to:", address);
  console.log("Transaction hash:", gateway.deploymentTransaction().hash);

  // Verify on Polygonscan
  if (hre.network.name === "polygon") {
    console.log("Waiting for block confirmations...");
    await gateway.deploymentTransaction().wait(5);
    
    console.log("Verifying on Polygonscan...");
    try {
      await hre.run("verify:verify", {
        address: address,
        constructorArguments: [USDT_POLYGON, MERCHANT, FEE_BPS],
      });
      console.log("Verified on Polygonscan!");
    } catch (error) {
      console.log("Verification failed:", error.message);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });