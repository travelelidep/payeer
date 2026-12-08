(function () {
  "use strict";

  const MINING_ABI = [
    "function claimMiningReward(bytes32 reportHash,uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits,uint256 deadline,bytes signature)",
    "function claimMiningReward(bytes32 reportHash,uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits,address referrer,uint256 deadline,bytes signature)",
    "function rewardFor(uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits) view returns (uint256)",
    "function rewardPool() view returns (uint256)",
    "function maxRewardPerClaim() view returns (uint256)",
    "function scoreFor(uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits) pure returns (uint256)",
    "function usedReports(bytes32 reportHash) view returns (bool)",
    "function balanceOf(address account) view returns (uint256)",
    "function name() view returns (string)",
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)",
  ];

  const WEIGHTS = { relay: 5, store: 8, uptime: 1, call: 10, reputation: 3 };
  const UNIT_NAMES = Object.keys(WEIGHTS);
  const MAX_UNITS = 1000000;

  const KNOWN_CHAINS = {
    137: {
      name: "Polygon",
      rpc: ["https://polygon-bor-rpc.publicnode.com"],
      symbol: "POL",
      explorer: "https://polygonscan.com",
    },
    80002: {
      name: "Polygon Amoy",
      rpc: ["https://polygon-amoy-bor-rpc.publicnode.com"],
      symbol: "POL",
      explorer: "https://amoy.polygonscan.com",
    },
  };

  const WC_PROJECT_ID =
    document.querySelector('meta[name="walletconnect-project-id"]')?.content || "";

  const state = {
    account: null,
    config: null,
    chainId: 137,
    rawProvider: null,
    ethersProvider: null,
    signer: null,
    referrer: null,
    fee: { enabled: false, free: true },
  };

  const $ = (id) => document.getElementById(id);

  function short(address) {
    return address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
  }

  function log(message) {
    const line = "[" + new Date().toLocaleTimeString() + "] " + message;
    $("log").textContent = line + "\n" + $("log").textContent;
  }

  function setMessage(text, kind) {
    const el = $("message");
    el.textContent = text || "";
    el.className = kind || "";
  }

  function friendlyError(error) {
    const code = error && error.code;
    const message = (error && (error.shortMessage || error.message)) || String(error);
    if (code === 4001 || /user rejected|rejected the request/i.test(message)) {
      return "Rechazaste la operación en la wallet.";
    }
    if (code === -32002) {
      return "Ya hay una solicitud abierta en MetaMask. Ábrela y confírmala.";
    }
    if (code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(message)) {
      return "Tu wallet no tiene POL suficiente para pagar la comisión y el gas.";
    }
    if (code === 4902) {
      return "La red Polygon no está añadida en tu wallet.";
    }
    if (/Failed to fetch dynamically imported module|Importing a module script failed|NetworkError/i.test(message)) {
      return "No se pudo cargar MetaMask. Revisa tu conexión e inténtalo de nuevo.";
    }
    return "No se pudo completar la operación.";
  }

  function showError(error) {
    const friendly = friendlyError(error);
    setMessage(friendly, "error");
    const original = (error && (error.shortMessage || error.message)) || String(error);
    log("ERROR: " + friendly + "\nOriginal: " + original);
  }

  function scoreOf(units) {
    return UNIT_NAMES.reduce((total, name) => total + units[name] * WEIGHTS[name], 0);
  }

  function unitsFromForm() {
    const units = {};
    for (const name of UNIT_NAMES) {
      const raw = $(name).value.trim();
      const value = Number(raw === "" ? "0" : raw);
      if (!Number.isSafeInteger(value) || value < 0 || value > MAX_UNITS) {
        setMessage("El valor de " + name + " debe ser un entero entre 0 y 1.000.000.", "error");
        return null;
      }
      units[name] = value;
    }
    return units;
  }

  function parseReferrer() {
    const ref = new URLSearchParams(location.search).get("ref");
    if (ref && ethers.isAddress(ref)) {
      state.referrer = ethers.getAddress(ref);
      $("refInfo").textContent = "Invitado por: " + short(state.referrer);
    }
  }

  function updateFeeUI() {
    const config = state.config || {};
    const split = config.split;
    const fee = state.fee || { enabled: false, free: true };
    const enabled = Boolean(fee.enabled) && !split;
    const free = enabled ? Boolean(fee.free) : true;

    if (split) {
      const ownerBps = Number(split.ownerBps) || 500;
      const referralBps = Number(split.referralBps) || 500;
      const userBps = 10000 - ownerBps - referralBps;
      $("feeAmount").textContent = ownerBps / 100 + "% owner";
      $("referralShare").textContent = referralBps / 100 + "% referido";
      $("feeInfo").textContent =
        "On-chain: " +
        userBps / 100 +
        "% usuario / " +
        ownerBps / 100 +
        "% owner / " +
        referralBps / 100 +
        "% referido";
      $("feeRecipient").textContent = config.owner
        ? "Owner: " + short(config.owner)
        : ownerBps / 100 + "% on-chain";
      $("statsSplit").textContent =
        ownerBps / 100 + "% owner + " + referralBps / 100 + "% referido";
      $("statsFees").textContent = "—";
      $("statsClaims").textContent = "—";
      $("referralPending").textContent = referralBps / 100 + "% por cobro";
      const isOwner =
        config.owner && state.account && config.owner.toLowerCase() === state.account.toLowerCase();
      $("ownerBadge").style.display = isOwner ? "inline-block" : "none";
      $("ownerBadge").textContent = "Owner: recibes el " + ownerBps / 100 + "% de cada cobro";
      $("claimBtn").textContent = "Reclamar recompensa";
    } else {
      $("feeAmount").textContent = enabled ? fee.amountPol + " POL" : "Gratis";
      $("referralShare").textContent = enabled
        ? fee.referralShareBps / 100 + "% del fee"
        : "—";
      $("feeInfo").textContent = !enabled
        ? "Minería gratis"
        : free
          ? "Sin comisión para tu wallet"
          : "Público con comisión";
      $("feeRecipient").textContent = enabled
        ? fee.amountPol + " POL → " + short(fee.recipient)
        : "Sin comisión";
      $("statsSplit").textContent = "—";
      $("ownerBadge").style.display = enabled && free ? "inline-block" : "none";
      $("ownerBadge").textContent = "Sin comisión para tu wallet";
      $("claimBtn").textContent = enabled && !free
        ? "Pagar " + fee.amountPol + " POL y reclamar"
        : "Reclamar recompensa";
    }
    $("claimBtn").disabled = !(state.config && state.config.configured) || !state.account;
    $("importBtn").disabled = !(state.config && state.config.contract);
  }

  async function loadConfig() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const suffix = state.account ? "?user=" + encodeURIComponent(state.account) : "";
      const response = await fetch("/api/mining/config" + suffix, { signal: controller.signal });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const config = await response.json();
      state.config = config;
      state.chainId = Number(config.chainId) || 137;
      state.fee = config.fee || { enabled: false, free: true };

      const chain = KNOWN_CHAINS[state.chainId];
      $("chainName").textContent = chain ? chain.name : "Chain " + state.chainId;
      $("contractAddr").textContent = config.contract || "No configurado";
      $("signer").textContent = config.reportSigner || "—";
      $("statusText").textContent = config.configured ? "Minería configurada" : "Minería sin configurar";
      $("statusDot").classList.toggle("off", !config.configured);
      updateFeeUI();
      return config;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error(
          "El relé tardó más de 8 s. En el plan gratis de Render puede estar despertando; reintenta."
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshOnChain() {
    const config = state.config;
    if (!config || !config.contract) return;
    const chain = KNOWN_CHAINS[state.chainId];
    const provider =
      state.ethersProvider || new ethers.JsonRpcProvider(chain ? chain.rpc[0] : undefined);
    const contract = new ethers.Contract(config.contract, MINING_ABI, provider);
    const [pool, symbol, decimals] = await Promise.all([
      contract.rewardPool(),
      contract.symbol(),
      contract.decimals(),
    ]);
    $("pool").textContent = ethers.formatUnits(pool, decimals) + " " + symbol;
    if (state.account) {
      const balance = await contract.balanceOf(state.account);
      $("walletPayn").textContent = ethers.formatUnits(balance, decimals) + " " + symbol;
    } else {
      $("walletPayn").textContent = "—";
    }
    log("Fondo on-chain: " + ethers.formatUnits(pool, decimals) + " " + symbol);
  }

  async function refreshEstimate() {
    const units = unitsFromForm();
    if (!units) return;
    const score = scoreOf(units);
    $("score").textContent = String(score);

    const config = state.config;
    if (config && config.contract) {
      try {
        const chain = KNOWN_CHAINS[state.chainId];
        const provider =
          state.ethersProvider || new ethers.JsonRpcProvider(chain ? chain.rpc[0] : undefined);
        const contract = new ethers.Contract(config.contract, MINING_ABI, provider);
        const [reward, maxClaim] = await Promise.all([
          contract.rewardFor(
            units.relay,
            units.store,
            units.uptime,
            units.call,
            units.reputation
          ),
          contract.maxRewardPerClaim(),
        ]);
        const formatted = ethers.formatUnits(reward, 18);
        $("reward").textContent =
          formatted + " PAYN" + (reward > maxClaim ? " · supera el tope por cobro" : "");
        return;
      } catch {
        // Fall back to the local estimate below.
      }
    }

    const factor = BigInt((config && config.rewardFactor) || "1000000000000000");
    $("reward").textContent = ethers.formatUnits(BigInt(score) * factor, 18) + " PAYN (sin halving)";
  }

  async function refreshStats() {
    const config = state.config || {};
    if (config.split) {
      $("statsFees").textContent = "—";
      $("statsClaims").textContent = "—";
      return;
    }
    try {
      const response = await fetch("/api/mining/stats");
      if (!response.ok) return;
      const stats = await response.json();
      $("statsFees").textContent = stats.totalFeesPol + " POL";
      $("statsClaims").textContent = String(stats.paidClaims);
    } catch {
      // Stats are optional.
    }
  }

  async function refreshReferral() {
    if (!state.account) {
      $("referralPending").textContent = "—";
      $("referralLink").value = "";
      $("copyRefBtn").disabled = true;
      return;
    }
    $("referralLink").value = location.origin + "/mining?ref=" + state.account;
    $("copyRefBtn").disabled = false;
    if (state.config && state.config.split) {
      const bps = Number(state.config.split.referralBps) || 500;
      $("referralPending").textContent = bps / 100 + "% por cobro";
      return;
    }
    try {
      const response = await fetch(
        "/api/mining/referrals?address=" + encodeURIComponent(state.account)
      );
      if (!response.ok) return;
      const data = await response.json();
      $("referralPending").textContent = data.pendingPol + " POL";
    } catch {
      // Referral credits are optional.
    }
  }

  async function ensureChain(provider) {
    if (!provider) throw new Error("No hay wallet conectada.");
    const target = "0x" + Number(state.chainId).toString(16);
    const current = await provider.request({ method: "eth_chainId" });
    if (String(current).toLowerCase() === target.toLowerCase()) return;

    const chain = KNOWN_CHAINS[state.chainId];
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: target }],
      });
    } catch (error) {
      if (error.code === 4902 || error.code === -32603) {
        if (!chain) throw new Error("Red desconocida: " + state.chainId);
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: target,
              chainName: chain.name,
              nativeCurrency: { name: chain.symbol, symbol: chain.symbol, decimals: 18 },
              rpcUrls: chain.rpc,
              blockExplorerUrls: [chain.explorer],
            },
          ],
        });
        return;
      }
      throw error;
    }
  }

  async function connectInjected(provider, preloadedAccounts) {
    const accounts = preloadedAccounts?.length
      ? preloadedAccounts
      : await provider.request({ method: "eth_requestAccounts" });
    if (!accounts || !accounts[0]) throw new Error("La wallet no devolvió ninguna cuenta.");

    state.rawProvider = provider;
    state.account = accounts[0];
    state.ethersProvider = new ethers.BrowserProvider(provider);
    state.signer = await state.ethersProvider.getSigner();

    $("walletAddr").textContent = short(state.account);
    $("connectBtn").textContent = short(state.account);
    log("Wallet conectada: " + state.account);

    await ensureChain(provider);
    await loadConfig();
    await refreshOnChain();
    await refreshEstimate();
    await refreshStats();
    await refreshReferral();

    if (state.referrer && state.referrer.toLowerCase() === state.account.toLowerCase()) {
      $("refInfo").textContent = "Este es tu propio link de referido.";
    } else if (state.referrer) {
      $("refInfo").textContent = "Invitado por: " + short(state.referrer);
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error("No se pudo cargar " + src));
      document.head.appendChild(script);
    });
  }

  async function connectWalletConnect() {
    await loadScript(
      "https://cdn.jsdelivr.net/npm/@walletconnect/ethereum-provider@2/dist/index.umd.min.js"
    );
    const EthereumProvider = window.EthereumProvider;
    if (!EthereumProvider) throw new Error("WalletConnect no está disponible.");
    const provider = await EthereumProvider.init({
      projectId: WC_PROJECT_ID,
      chains: [state.chainId],
      optionalChains: [137],
      showQrModal: true,
    });
    await provider.enable();
    await connectInjected(provider);
  }

  async function connectMetaMaskSDK() {
    setMessage("Cargando conexión segura con MetaMask…", "ok");
    const mod = await import("https://esm.sh/@metamask/sdk@0.34.0?bundle");
    const MetaMaskSDK = mod.MetaMaskSDK || mod.default;
    if (!MetaMaskSDK) throw new Error("MetaMask SDK no está disponible.");

    const sdk = new MetaMaskSDK({
      dappMetadata: {
        name: "Payeer Nexus",
        url: location.origin,
      },
      readonlyRPCMap: { "0x89": "https://polygon-bor-rpc.publicnode.com" },
      extensionOnly: false,
      checkInstallationImmediately: false,
      useDeeplink: true,
      headless: false,
      enableAnalytics: false,
    });

    setMessage("Confirma la conexión en MetaMask. Volverás automáticamente a Payeer.", "ok");
    const accounts = await sdk.connect();
    const provider = sdk.getProvider();
    if (!provider) throw new Error("MetaMask no devolvió un proveedor.");
    await connectInjected(provider, accounts);
  }

  async function connectWallet() {
    try {
      setMessage("");
      const injected = window.ethereum || window.BinanceChain;
      if (injected) return await connectInjected(injected);
      if (WC_PROJECT_ID) return await connectWalletConnect();
      return await connectMetaMaskSDK();
    } catch (error) {
      showError(error);
    }
  }

  async function claim() {
    try {
      setMessage("");
      if (!state.account) await connectWallet();
      if (!state.account) return;

      const config = state.config && state.config.configured ? state.config : await loadConfig();
      if (!config.configured || !config.contract) {
        throw new Error("La minería on-chain no está configurada en el relé.");
      }

      const units = unitsFromForm();
      if (!units) return;
      if (scoreOf(units) <= 0) {
        setMessage("Agrega al menos una unidad antes de reclamar.", "error");
        return;
      }

      const nonce = crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + "-" + Math.random().toString(36).slice(2);
      const reportHash = ethers.keccak256(ethers.toUtf8Bytes(state.account + ":" + nonce));

      await ensureChain(state.rawProvider);
      const browserProvider = new ethers.BrowserProvider(state.rawProvider);
      const signer = await browserProvider.getSigner();
      const contract = new ethers.Contract(config.contract, MINING_ABI, signer);

      const [reward, maxClaim] = await Promise.all([
        contract.rewardFor(
          units.relay,
          units.store,
          units.uptime,
          units.call,
          units.reputation
        ),
        contract.maxRewardPerClaim(),
      ]);
      log("Recompensa on-chain: " + ethers.formatUnits(reward, 18) + " PAYN");
      if (reward <= 0n) {
        setMessage("La recompensa calculada es 0. Ajusta las unidades.", "error");
        return;
      }
      if (reward > maxClaim) {
        setMessage(
          "La recompensa (" +
            ethers.formatUnits(reward, 18) +
            " PAYN) supera el tope por cobro del contrato (" +
            ethers.formatUnits(maxClaim, 18) +
            " PAYN).",
          "error"
        );
        return;
      }

      setMessage("Comprobando si puedes cobrar…", "ok");
      const eligibilityResponse = await fetch(
        "/api/mining/eligibility?user=" +
          encodeURIComponent(state.account) +
          "&reportHash=" +
          encodeURIComponent(reportHash)
      );
      const eligibility = await eligibilityResponse.json();
      if (!eligibilityResponse.ok || !eligibility.ok) {
        setMessage(eligibility.error || "No puedes cobrar ahora.", "error");
        log("Elegibilidad: " + (eligibility.error || "no"));
        return;
      }

      let paymentTxHash = null;
      const fee = state.fee || { enabled: false, free: true };
      if (fee.enabled && !fee.free && !config.split) {
        setMessage("Enviando comisión de " + fee.amountPol + " POL…", "ok");
        const feeTx = await signer.sendTransaction({
          to: fee.recipient,
          value: ethers.parseEther(fee.amountPol),
        });
        log("Comisión enviada: " + feeTx.hash);
        await feeTx.wait();
        paymentTxHash = feeTx.hash;
        log("Comisión confirmada.");
      }

      setMessage("Pidiendo vale firmado…", "ok");
      const response = await fetch("/api/mining/voucher", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user: state.account,
          peerId: state.account,
          nonce,
          reportHash,
          units,
          paymentTxHash,
          referrer: state.referrer || undefined,
        }),
      });
      const voucher = await response.json();
      if (!response.ok) {
        setMessage(voucher.error || "HTTP " + response.status, "error");
        log("ERROR: " + (voucher.error || response.status));
        return;
      }
      log(
        "Vale firmado recibido. Caduca en " +
          Math.max(0, voucher.deadline - Math.floor(Date.now() / 1000)) +
          " s."
      );
      if (voucher.referralCreditPol) {
        log("Crédito de referido registrado: " + voucher.referralCreditPol + " POL.");
      }

      setMessage("Firmando el cobro en MetaMask…", "ok");
      let tx;
      if (config.version === 2) {
        tx = await contract.claimMiningReward(
          reportHash,
          units.relay,
          units.store,
          units.uptime,
          units.call,
          units.reputation,
          voucher.referrer || ethers.ZeroAddress,
          voucher.deadline,
          voucher.signature
        );
      } else {
        tx = await contract.claimMiningReward(
          reportHash,
          units.relay,
          units.store,
          units.uptime,
          units.call,
          units.reputation,
          voucher.deadline,
          voucher.signature
        );
      }
      log("Transacción enviada: " + tx.hash);
      setMessage("Esperando confirmación en Polygon…", "ok");

      const receipt = await tx.wait();
      const chain = KNOWN_CHAINS[state.chainId];
      log(
        "Confirmada en el bloque " + receipt.blockNumber + ". Gas usado: " + receipt.gasUsed.toString()
      );
      if (chain) log("Explorador: " + chain.explorer + "/tx/" + receipt.hash);

      setMessage("Cobrado. Revisa tu wallet.", "ok");
      for (const name of UNIT_NAMES) $(name).value = "0";
      await refreshOnChain();
      await refreshEstimate();
      await refreshStats();
      await refreshReferral();
    } catch (error) {
      showError(error);
    }
  }

  async function importToken() {
    try {
      const config = state.config;
      if (!config || !config.contract) throw new Error("El contrato no está configurado.");
      const provider = state.rawProvider || window.ethereum || window.BinanceChain;
      if (!provider) throw new Error("Conecta una wallet primero.");

      await provider.request({
        method: "wallet_watchAsset",
        params: {
          type: "ERC20",
          options: { address: config.contract, symbol: "payn", decimals: 18 },
        },
      });
      log("Token payn añadido a MetaMask.");
      setMessage("Token añadido a MetaMask.", "ok");
    } catch (error) {
      showError(error);
    }
  }

  async function copyReferral() {
    const link = $("referralLink").value;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      $("referralLink").select();
      document.execCommand("copy");
    }
    setMessage("Link de referido copiado.", "ok");
    log("Link copiado: " + link);
  }

  async function init() {
    if (typeof ethers === "undefined") {
      $("statusText").textContent = "No se pudo cargar ethers";
      $("statusDot").classList.add("off");
      setMessage("No se pudo cargar la librería ethers desde el CDN.", "error");
      return;
    }

    parseReferrer();

    $("connectBtn").addEventListener("click", connectWallet);
    $("claimBtn").addEventListener("click", claim);
    $("maxClaimBtn").addEventListener("click", () => {
      for (const name of UNIT_NAMES) $(name).value = "0";
      $("call").value = "100000";
      refreshEstimate();
    });
    $("importBtn").addEventListener("click", importToken);
    $("copyRefBtn").addEventListener("click", copyReferral);
    $("refreshBtn").addEventListener("click", async () => {
      try {
        await loadConfig();
        await refreshOnChain();
        await refreshEstimate();
        await refreshStats();
        await refreshReferral();
      } catch (error) {
        showError(error);
      }
    });
    for (const name of UNIT_NAMES) $(name).addEventListener("input", refreshEstimate);

    try {
      await loadConfig();
      await refreshOnChain();
      await refreshEstimate();
      await refreshStats();
      await refreshReferral();
    } catch (error) {
      showError(error);
    }

    const injected = window.ethereum || window.BinanceChain;
    if (injected) {
      try {
        const accounts = await injected.request({ method: "eth_accounts" });
        if (accounts && accounts[0]) await connectInjected(injected);
      } catch {
        // The user can still connect manually.
      }
    }
  }

  init();
})();
