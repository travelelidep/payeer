#!/usr/bin/env node
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { ethers } = require("ethers");

const ROUTER = "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff"; // QuickSwap V2
const FACTORY = "0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32";
const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const PAYN = process.env.PAYN_ADDRESS || "0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a";

const erc20Abi = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
];
const routerAbi = [
  "function addLiquidityETH(address token,uint256 amountTokenDesired,uint256 amountTokenMin,uint256 amountETHMin,address to,uint256 deadline) payable returns (uint256 amountToken,uint256 amountETH,uint256 liquidity)",
];
const factoryAbi = ["function getPair(address,address) view returns (address)"];
const pairAbi = [
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function token0() view returns (address)",
  "function balanceOf(address) view returns (uint256)",
];

async function main() {
  const rpcUrl = process.env.RPC_URL || "https://polygon-bor-rpc.publicnode.com";
  const privateKey = process.env.PRIVATE_KEY || process.env.DEPLOYER_KEY;
  if (!privateKey) throw new Error("Falta PRIVATE_KEY en contracts/.env");

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  const paynAmount = ethers.parseUnits(process.env.PAYN_AMOUNT || "10000", 18);
  const polAmount = ethers.parseEther(process.env.POL_AMOUNT || "100");
  const slippageBps = BigInt(process.env.SLIPPAGE_BPS || "100");
  const deadline = Math.floor(Date.now() / 1000) + Number(process.env.DEADLINE_MINUTES || "20") * 60;
  const dryRun = process.env.DRY_RUN !== "false";

  const payn = new ethers.Contract(PAYN, erc20Abi, wallet);
  const router = new ethers.Contract(ROUTER, routerAbi, wallet);
  const factory = new ethers.Contract(FACTORY, factoryAbi, provider);

  const [paynBalance, polBalance, allowance, pairAddress] = await Promise.all([
    payn.balanceOf(wallet.address),
    provider.getBalance(wallet.address),
    payn.allowance(wallet.address, ROUTER),
    factory.getPair(PAYN, WMATIC),
  ]);

  console.log("Wallet:", wallet.address);
  console.log("PAYN disponible:", ethers.formatUnits(paynBalance, 18));
  console.log("POL disponible:", ethers.formatEther(polBalance));
  console.log("Par actual:", pairAddress === ethers.ZeroAddress ? "NO EXISTE (se creará)" : pairAddress);
  console.log("Añadir:", ethers.formatUnits(paynAmount, 18), "PAYN +", ethers.formatEther(polAmount), "POL");
  console.log("Precio inicial aproximado:", Number(ethers.formatEther(polAmount)) / Number(ethers.formatUnits(paynAmount, 18)), "POL por PAYN");

  if (paynBalance < paynAmount) throw new Error("PAYN insuficiente en la wallet");
  if (polBalance <= polAmount) throw new Error("POL insuficiente en la wallet (deja margen para gas)");

  if (dryRun) {
    console.log("DRY_RUN=true: no se envió ninguna transacción. Usa DRY_RUN=false para ejecutar.");
    return;
  }

  if (allowance < paynAmount) {
    console.log("Aprobando PAYN al router...");
    const approveTx = await payn.approve(ROUTER, paynAmount);
    console.log("approve:", approveTx.hash);
    await approveTx.wait();
  }

  const amountTokenMin = (paynAmount * (10000n - slippageBps)) / 10000n;
  const amountETHMin = (polAmount * (10000n - slippageBps)) / 10000n;

  console.log("Enviando addLiquidityETH...");
  const tx = await router.addLiquidityETH(
    PAYN,
    paynAmount,
    amountTokenMin,
    amountETHMin,
    wallet.address,
    deadline,
    { value: polAmount }
  );
  console.log("tx:", tx.hash);
  console.log("Polygonscan:", "https://polygonscan.com/tx/" + tx.hash);
  const receipt = await tx.wait();
  console.log("Confirmada en el bloque", receipt.blockNumber);

  const pair = await factory.getPair(PAYN, WMATIC);
  if (pair !== ethers.ZeroAddress) {
    const pairContract = new ethers.Contract(pair, pairAbi, provider);
    const [reserves, token0, lpBalance] = await Promise.all([
      pairContract.getReserves(),
      pairContract.token0(),
      pairContract.balanceOf(wallet.address),
    ]);
    const paynIs0 = token0.toLowerCase() === PAYN.toLowerCase();
    console.log("Par:", pair);
    console.log("Reservas PAYN:", ethers.formatUnits(paynIs0 ? reserves[0] : reserves[1], 18));
    console.log("Reservas POL:", ethers.formatEther(paynIs0 ? reserves[1] : reserves[0]));
    console.log("LP tokens en tu wallet:", ethers.formatEther(lpBalance));
    console.log("Importante: bloquea esos LP tokens (Team.Finance, Unicrypt o un locker) para dar confianza.");
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
