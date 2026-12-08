import { readFileSync } from "fs";
import { join } from "path";
import { Contract, ContractFactory, JsonRpcProvider, Wallet, formatUnits, getAddress, parseUnits, recoverAddress } from "ethers";
import { MINING_WEIGHTS } from "../src/mining/config.js";
import { reportHashFor, signVoucher, voucherDigest } from "../src/mining/voucher.js";

const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const DEPLOYER_KEY =
  process.env.DEPLOYER_KEY || "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const CHAIN_ID = Number(process.env.CHAIN_ID || "137");

const artifact = JSON.parse(
  readFileSync(join(process.cwd(), "contracts", "artifacts", "PayeerNexusToken.json"), "utf8")
);

function assertEqual(label: string, actual: unknown, expected: unknown) {
  if (String(actual) !== String(expected)) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
  console.log(`OK  ${label} = ${actual}`);
}

function assertRevert(label: string, error: any, pattern: RegExp) {
  const message = error?.shortMessage || error?.message || String(error);
  if (!pattern.test(message)) {
    throw new Error(`${label}: unexpected error: ${message}`);
  }
  console.log(`OK  ${label}: rejected (${message})`);
}

async function main() {
  const provider = new JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();
  assertEqual("chainId", network.chainId, CHAIN_ID);

  const deployer = new Wallet(DEPLOYER_KEY, provider);
  const owner = getAddress("0x000000000000000000000000000000000000abcd");
  const signer = Wallet.createRandom();
  const user = Wallet.createRandom();

  console.log("Deployer:", deployer.address);
  console.log("Report signer:", signer.address);
  console.log("User:", user.address);

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const token = (await factory.deploy(
    owner,
    signer.address,
    parseUnits("1000000", 18),
    365n * 24n * 60n * 60n,
    1000000000000000n,
    parseUnits("100000", 18),
    parseUnits("1000", 18),
    3600n
  )) as Contract;
  await token.waitForDeployment();
  const address = await token.getAddress();
  console.log("Token:", address);

  const [name, symbol, decimals, totalSupply, pool, onChainOwner, reportSigner, paused, annualCap, halving, factor, maxClaim, cooldown] =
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

  assertEqual("name", name, "payeer nexus");
  assertEqual("symbol", symbol, "payn");
  assertEqual("decimals", decimals, 18n);
  assertEqual("totalSupply", formatUnits(totalSupply, 18), "1000000.0");
  assertEqual("rewardPool", formatUnits(pool, 18), "1000000.0");
  assertEqual("owner (distinto del deployer)", onChainOwner, "0x000000000000000000000000000000000000ABcD");
  assertEqual("deployer != owner", deployer.address.toLowerCase() !== owner.toLowerCase(), true);
  assertEqual("reportSigner", reportSigner, signer.address);
  assertEqual("paused", paused, false);
  assertEqual("annualMintCap", formatUnits(annualCap, 18), "100000.0");
  assertEqual("halvingInterval", halving, 31536000n);
  assertEqual("rewardFactor", factor, 1000000000000000n);
  assertEqual("maxRewardPerClaim", formatUnits(maxClaim, 18), "1000.0");
  assertEqual("claimCooldown", cooldown, 3600n);

  const config = {
    chainId: CHAIN_ID,
    contract: address,
    reportSignerKey: signer.privateKey,
    reportSignerAddress: signer.address,
    voucherTtlSeconds: 600,
    rewardFactor: "1000000000000000",
    weights: MINING_WEIGHTS,
  };

  const units = { relay: 10, store: 4, uptime: 20, call: 2, reputation: 5 };
  const score = await token.scoreFor(units.relay, units.store, units.uptime, units.call, units.reputation);
  assertEqual("scoreFor", score, 10 * 5 + 4 * 8 + 20 * 1 + 2 * 10 + 5 * 3);

  const expectedReward = await token.rewardFor(units.relay, units.store, units.uptime, units.call, units.reputation);
  assertEqual("rewardFor (PAYN)", formatUnits(expectedReward, 18), "0.137");

  const reportHash = reportHashFor(user.address, "e2e-nonce-1");
  const voucher = signVoucher(config, { user: user.address, reportHash, units });

  const localDigest = voucherDigest(config, user.address, reportHash, units, voucher.deadline);
  const onChainDigest = await token.digestFor(
    user.address,
    reportHash,
    units.relay,
    units.store,
    units.uptime,
    units.call,
    units.reputation,
    voucher.deadline
  );
  assertEqual("digest backend == digest contrato", localDigest, onChainDigest);

  const recovered = recoverAddress(localDigest, voucher.signature);
  assertEqual("firma recupera al reportSigner", recovered, signer.address);

  const tokenAsUser = token.connect(user.connect(provider)) as Contract;
  await tokenAsUser.claimMiningReward.staticCall(
    reportHash,
    units.relay,
    units.store,
    units.uptime,
    units.call,
    units.reputation,
    voucher.deadline,
    voucher.signature
  );
  console.log("OK  staticCall con vale válido: aceptado");

  const attacker = Wallet.createRandom();
  const badConfig = { ...config, reportSignerKey: attacker.privateKey, reportSignerAddress: attacker.address };
  const badVoucher = signVoucher(badConfig, { user: user.address, reportHash, units });
  try {
    await tokenAsUser.claimMiningReward.staticCall(
      reportHash,
      units.relay,
      units.store,
      units.uptime,
      units.call,
      units.reputation,
      badVoucher.deadline,
      badVoucher.signature
    );
    throw new Error("El vale manipulado fue aceptado");
  } catch (error: any) {
    assertRevert("staticCall con vale manipulado", error, /Invalid signature/);
  }

  await provider.send("anvil_setBalance", [user.address, "0x56BC75E2D63100000"]);
  const tx = await tokenAsUser.claimMiningReward(
    reportHash,
    units.relay,
    units.store,
    units.uptime,
    units.call,
    units.reputation,
    voucher.deadline,
    voucher.signature
  );
  const receipt = await tx.wait();
  console.log("OK  cobro real confirmado en bloque", receipt.blockNumber, "gas", receipt.gasUsed.toString());

  const balance = await token.balanceOf(user.address);
  assertEqual("balance del usuario (PAYN)", formatUnits(balance, 18), "0.137");
  assertEqual("fondo restante (PAYN)", formatUnits(await token.rewardPool(), 18), "999999.863");
  assertEqual("reportHash usado", await token.usedReports(reportHash), true);

  const event = receipt.logs
    .map((entry: any) => {
      try {
        return token.interface.parseLog(entry);
      } catch {
        return null;
      }
    })
    .find((parsed: any) => parsed?.name === "MiningRewardClaimed");
  if (!event) throw new Error("No se encontró el evento MiningRewardClaimed");
  assertEqual("evento reward (PAYN)", formatUnits(event.args.reward, 18), "0.137");

  try {
    await tokenAsUser.claimMiningReward.staticCall(
      reportHash,
      units.relay,
      units.store,
      units.uptime,
      units.call,
      units.reputation,
      voucher.deadline,
      voucher.signature
    );
    throw new Error("El replay fue aceptado");
  } catch (error: any) {
    assertRevert("replay del mismo reportHash", error, /Report already claimed/);
  }

  console.log("\nE2E completo: contrato, digest, firma, cobro y anti-replay verificados.");
}

main().catch((error) => {
  console.error("\nE2E FAILED:", error.shortMessage || error.message || error);
  process.exit(1);
});
