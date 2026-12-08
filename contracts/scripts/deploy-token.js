#!/usr/bin/env node
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const root = path.join(__dirname, "..");
const artifactPath = path.join(root, "artifacts", "PayeerNexusToken.json");

function env(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error("Missing required env var: " + name);
  return value;
}

function tokens(value) {
  return ethers.parseUnits(String(value), 18);
}

async function main() {
  const rpcUrl = required("RPC_URL");
  const deployerKey = required("DEPLOYER_KEY");
  const reportSigner = ethers.getAddress(required("REPORT_SIGNER_ADDRESS"));
  const expectedChainId = Number(env("EXPECTED_CHAIN_ID", "137"));

  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== expectedChainId) {
    throw new Error(
      "Wrong chain: RPC returned " + network.chainId + " but EXPECTED_CHAIN_ID is " + expectedChainId
    );
  }

  const deployer = new ethers.Wallet(deployerKey, provider);
  const owner = ethers.getAddress(required("OWNER_ADDRESS"));
  const balance = await provider.getBalance(deployer.address);

  const args = [
    owner,
    reportSigner,
    tokens(env("INITIAL_SUPPLY", "1000000")),
    BigInt(env("HALVING_SECONDS", "31536000")),
    BigInt(env("REWARD_FACTOR", "1000000000000000")),
    tokens(env("ANNUAL_MINT_CAP", "100000")),
    tokens(env("MAX_REWARD_PER_CLAIM", "1000")),
    BigInt(env("CLAIM_COOLDOWN_SECONDS", "3600")),
  ];

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const deployTx = await factory.getDeployTransaction(...args);

  console.log("Network:", network.chainId.toString());
  console.log("Deployer:", deployer.address);
  console.log("Deployer balance:", ethers.formatEther(balance), "POL");
  console.log("Owner:", owner);
  console.log("Report signer:", reportSigner);

  const simulated = await provider.call({ from: deployer.address, data: deployTx.data });
  const simulatedBytes = (simulated.length - 2) / 2;
  if (simulated === "0x" || simulatedBytes === 0) {
    throw new Error("Deployment simulation returned no code");
  }
  console.log("eth_call simulation: OK,", simulatedBytes, "runtime bytes");

  const gasEstimate = await provider.estimateGas({ from: deployer.address, data: deployTx.data });
  const marginPercent = BigInt(env("GAS_MARGIN_PERCENT", "30"));
  const gasLimit = (gasEstimate * (100n + marginPercent)) / 100n;

  const feeData = await provider.getFeeData();
  const gasPrice = env("GAS_PRICE_WEI", null)
    ? BigInt(env("GAS_PRICE_WEI"))
    : feeData.maxFeePerGas || feeData.gasPrice || 0n;
  const cost = gasLimit * gasPrice;

  console.log("Gas estimate:", gasEstimate.toString());
  console.log("Gas limit with " + marginPercent + "% margin:", gasLimit.toString());
  console.log("Gas price:", gasPrice.toString(), "wei");
  console.log("Estimated max cost:", ethers.formatEther(cost), "POL");

  if (env("DRY_RUN", "false") === "true") {
    console.log("DRY_RUN=true, deployment not sent.");
    return;
  }

  // Keep the broadcast fee in sync with the estimate when GAS_PRICE_WEI is set.
  const feeOverrides = env("GAS_PRICE_WEI", null) ? { gasPrice } : {};
  const contract = await factory.deploy(...args, { gasLimit, ...feeOverrides });
  const receipt = await contract.deploymentTransaction().wait();
  const address = await contract.getAddress();
  console.log("Deployed at:", address);
  console.log("Transaction:", receipt.hash);
  console.log("Block:", receipt.blockNumber);

  const token = new ethers.Contract(address, artifact.abi, provider);
  const [name, symbol, decimals, totalSupply, pool, contractOwner, signer, paused, cap, halving, factor, maxClaim, cooldown] =
    await Promise.all([
      token.name(),
      token.symbol(),
      token.decimals(),
      token.totalSupply(),
      token.rewardPool(),
      token.owner(),
      token.reportSigner(),
      token.paused(),
      token.annualMintCap(),
      token.halvingInterval(),
      token.rewardFactor(),
      token.maxRewardPerClaim(),
      token.claimCooldown(),
    ]);

  console.log("--- on-chain state ---");
  console.log("name:", name);
  console.log("symbol:", symbol);
  console.log("decimals:", decimals.toString());
  console.log("totalSupply:", ethers.formatUnits(totalSupply, 18));
  console.log("rewardPool:", ethers.formatUnits(pool, 18));
  console.log("owner:", contractOwner);
  console.log("reportSigner:", signer);
  console.log("paused:", paused);
  console.log("annualMintCap:", ethers.formatUnits(cap, 18));
  console.log("halvingInterval:", halving.toString(), "seconds");
  console.log("rewardFactor:", factor.toString());
  console.log("maxRewardPerClaim:", ethers.formatUnits(maxClaim, 18));
  console.log("claimCooldown:", cooldown.toString(), "seconds");

  const deploymentsDir = path.join(root, "deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });
  const record = {
    chainId: Number(network.chainId),
    address,
    transaction: receipt.hash,
    block: receipt.blockNumber,
    owner,
    reportSigner,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(deploymentsDir, network.chainId.toString() + ".json"),
    JSON.stringify(record, null, 2)
  );
  console.log("Deployment record:", path.join(deploymentsDir, network.chainId.toString() + ".json"));
}

main().catch((error) => {
  console.error("Deployment failed:", error.shortMessage || error.message || error);
  process.exit(1);
});
