(function () {
  "use strict";

  const PAYN = "0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a";
  const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
  const ROUTER = "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff";
  const FACTORY = "0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32";
  const READ_RPC = "https://polygon-bor-rpc.publicnode.com";

  const ERC20_ABI = [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)",
  ];
  const ROUTER_ABI = [
    "function addLiquidityETH(address token,uint256 amountTokenDesired,uint256 amountTokenMin,uint256 amountETHMin,address to,uint256 deadline) payable returns (uint256 amountToken,uint256 amountETH,uint256 liquidity)",
  ];
  const FACTORY_ABI = ["function getPair(address,address) view returns (address)"];
  const PAIR_ABI = [
    "function getReserves() view returns (uint112,uint112,uint32)",
    "function token0() view returns (address)",
    "function balanceOf(address) view returns (uint256)",
  ];

  const state = { account: null, provider: null };

  function $(id) {
    return document.getElementById(id);
  }

  function short(address) {
    return address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
  }

  function log(message) {
    const el = $("log");
    if (!el) return;
    el.textContent = "[" + new Date().toLocaleTimeString() + "] " + message + "\n" + el.textContent;
  }

  function setStatus(message, kind) {
    const el = $("status");
    if (!el) return;
    el.textContent = message || "";
    el.className = "hint" + (kind ? " " + kind : "");
  }

  function readProvider() {
    return new ethers.JsonRpcProvider(READ_RPC, 137, { staticNetwork: true });
  }

  function updatePrice() {
    const payn = Number($("paynAmount").value);
    const pol = Number($("polAmount").value);
    if (!payn || !pol || payn <= 0 || pol <= 0) {
      $("priceInfo").textContent = "—";
      return;
    }
    $("priceInfo").textContent = (pol / payn).toFixed(8) + " POL por PAYN";
  }

  async function refreshBalances() {
    if (!state.account || !state.provider) return;
    const provider = new ethers.BrowserProvider(state.provider);
    const payn = new ethers.Contract(PAYN, ERC20_ABI, provider);
    const [paynBalance, polBalance, allowance] = await Promise.all([
      payn.balanceOf(state.account),
      provider.getBalance(state.account),
      payn.allowance(state.account, ROUTER),
    ]);
    $("paynBalance").textContent = ethers.formatUnits(paynBalance, 18);
    $("polBalance").textContent = ethers.formatEther(polBalance);
    $("allowanceInfo").textContent =
      allowance > 0n ? ethers.formatUnits(allowance, 18) + " PAYN" : "Sin aprobar";
  }

  async function refreshPair() {
    try {
      const provider = readProvider();
      const factory = new ethers.Contract(FACTORY, FACTORY_ABI, provider);
      const pair = await factory.getPair(PAYN, WMATIC);
      if (pair === ethers.ZeroAddress) {
        $("pairInfo").textContent =
          "El par PAYN/WPOL no existe todavía. Se creará con la proporción que indiques.";
        return;
      }
      const pairContract = new ethers.Contract(pair, PAIR_ABI, provider);
      const [reserves, token0] = await Promise.all([
        pairContract.getReserves(),
        pairContract.token0(),
      ]);
      const paynIs0 = token0.toLowerCase() === PAYN.toLowerCase();
      const paynReserve = Number(ethers.formatUnits(paynIs0 ? reserves[0] : reserves[1], 18));
      const polReserve = Number(ethers.formatEther(paynIs0 ? reserves[1] : reserves[0]));
      const price = paynReserve > 0 ? polReserve / paynReserve : 0;
      $("pairInfo").textContent =
        "Par existente: " +
        pair +
        " · " +
        paynReserve.toFixed(2) +
        " PAYN / " +
        polReserve.toFixed(4) +
        " POL · precio actual " +
        price.toFixed(8) +
        " POL/PAYN";
    } catch (error) {
      $("pairInfo").textContent = "No se pudo leer el par: " + (error.message || error);
    }
  }

  async function connect() {
    try {
      if (typeof ethers === "undefined") throw new Error("No se pudo cargar ethers.");
      if (!window.PayeerWallet) throw new Error("No se pudo cargar wallet.js.");
      const result = await window.PayeerWallet.connect();
      state.provider = result.provider;
      state.account = result.account;
      await window.PayeerWallet.ensureChain(state.provider, 137);
      $("connectBtn").textContent = short(state.account);
      $("walletAddr").textContent = state.account;
      $("chainInfo").textContent = "Polygon (137)";
      setStatus("Wallet conectada.", "ok");
      log("Wallet conectada: " + state.account);
      await refreshBalances();
      await refreshPair();
    } catch (error) {
      setStatus(error.message || String(error), "error");
      log("ERROR: " + (error.message || error));
    }
  }

  async function addToken() {
    try {
      if (!state.account) await connect();
      if (!state.account) return;
      await state.provider.request({
        method: "wallet_watchAsset",
        params: {
          type: "ERC20",
          options: {
            address: PAYN,
            symbol: "PAYN",
            decimals: 18,
            image: location.origin + "/payn-logo.png",
          },
        },
      });
      setStatus("PAYN añadido a MetaMask.", "ok");
      log("PAYN añadido a MetaMask.");
    } catch (error) {
      setStatus(error.message || String(error), "error");
      log("ERROR: " + (error.message || error));
    }
  }

  async function addLiquidity() {
    try {
      if (!state.account) await connect();
      if (!state.account) return;
      await window.PayeerWallet.ensureChain(state.provider, 137);

      const paynText = $("paynAmount").value.trim();
      const polText = $("polAmount").value.trim();
      const slippageText = $("slippage").value.trim();
      if (!paynText || !polText) throw new Error("Indica cuánto PAYN y cuánto POL quieres aportar.");

      let paynAmount;
      let polAmount;
      try {
        paynAmount = ethers.parseUnits(paynText.replace(",", "."), 18);
        polAmount = ethers.parseEther(polText.replace(",", "."));
      } catch {
        throw new Error("Monto inválido. Usa solo números, por ejemplo 10000 y 100.");
      }
      const slippageValue = Number(String(slippageText || "1").replace("%", "").replace(",", "."));
      if (!Number.isFinite(slippageValue) || slippageValue < 0) {
        throw new Error("Slippage inválido. Escribe un número, por ejemplo 1.");
      }
      const slippageBps = BigInt(Math.round(Math.min(50, slippageValue) * 100));
      if (paynAmount <= 0n || polAmount <= 0n) throw new Error("Los montos deben ser mayores que cero.");

      const browserProvider = new ethers.BrowserProvider(state.provider);
      const signer = await browserProvider.getSigner();
      const payn = new ethers.Contract(PAYN, ERC20_ABI, signer);
      const router = new ethers.Contract(ROUTER, ROUTER_ABI, signer);

      const [paynBalance, polBalance, allowance] = await Promise.all([
        payn.balanceOf(state.account),
        browserProvider.getBalance(state.account),
        payn.allowance(state.account, ROUTER),
      ]);
      if (paynBalance < paynAmount) throw new Error("No tienes suficiente PAYN en esta wallet.");
      if (polBalance < polAmount + ethers.parseEther("1")) {
        throw new Error("Necesitas al menos 1 POL extra para gas además del monto de liquidez.");
      }

      if (allowance < paynAmount) {
        setStatus("Aprobando PAYN en MetaMask…", "ok");
        const approveTx = await payn.approve(ROUTER, paynAmount);
        log("approve: " + approveTx.hash);
        await approveTx.wait();
        log("PAYN aprobado.");
        await refreshBalances();
      } else {
        log("PAYN ya aprobado; no hace falta otra aprobación.");
      }

      const amountTokenMin = (paynAmount * (10000n - slippageBps)) / 10000n;
      const amountETHMin = (polAmount * (10000n - slippageBps)) / 10000n;
      const deadline = Math.floor(Date.now() / 1000) + 20 * 60;

      setStatus("Simulando la operación antes de firmar…", "ok");
      try {
        await router.addLiquidityETH.staticCall(
          PAYN,
          paynAmount,
          amountTokenMin,
          amountETHMin,
          state.account,
          deadline,
          { value: polAmount }
        );
      } catch (simulationError) {
        throw new Error(
          "La simulación falló: " + (simulationError.shortMessage || simulationError.message)
        );
      }

      setStatus("Firmando addLiquidityETH en MetaMask…", "ok");
      const tx = await router.addLiquidityETH(
        PAYN,
        paynAmount,
        amountTokenMin,
        amountETHMin,
        state.account,
        deadline,
        { value: polAmount }
      );
      log("tx: " + tx.hash);
      log("Polygonscan: https://polygonscan.com/tx/" + tx.hash);
      setStatus("Esperando confirmación en Polygon…", "ok");
      const receipt = await tx.wait();
      setStatus("Liquidez añadida en el bloque " + receipt.blockNumber + ".", "ok");
      log("Confirmada: https://polygonscan.com/tx/" + receipt.hash);
      await refreshBalances();
      await refreshPair();
    } catch (error) {
      const raw = error.shortMessage || error.message || String(error);
      const rejected = error.code === "ACTION_REJECTED" || /user rejected|rechaz/i.test(raw);
      const message = rejected
        ? "Rechazaste la transacción en MetaMask. Pulsa «Reintentar solo la liquidez» y confirma la transacción."
        : raw;
      setStatus(message, "error");
      log("ERROR: " + message);
      try {
        await refreshBalances();
        await refreshPair();
      } catch {}
    }
  }

  $("connectBtn").addEventListener("click", connect);
  $("addTokenBtn").addEventListener("click", addToken);
  $("addBtn").addEventListener("click", addLiquidity);
  $("retryBtn").addEventListener("click", addLiquidity);
  $("paynAmount").addEventListener("input", updatePrice);
  $("polAmount").addEventListener("input", updatePrice);
  updatePrice();
  refreshPair();

  (async () => {
    try {
      if (!window.PayeerWallet) return;
      const restored = await window.PayeerWallet.restore();
      if (restored) await connect();
    } catch {
      // The user can connect manually.
    }
  })();
})();
