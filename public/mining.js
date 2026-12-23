(function () {
  "use strict";

  const MINING_ABI = [
    "function claimMiningReward(bytes32 reportHash,uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits,uint256 deadline,bytes signature)",
    "function claimMiningReward(bytes32 reportHash,uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits,address referrer,uint256 deadline,bytes signature)",
    "function rewardFor(uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits) view returns (uint256)",
    "function rewardPool() view returns (uint256)",
    "function maxRewardPerClaim() view returns (uint256)",
    "function BPS_DENOMINATOR() view returns (uint256)",
    "function REFERRAL_BPS() view returns (uint256)",
    "function OWNER_FEE_BPS() view returns (uint256)",
    "function scoreFor(uint256 relayUnits,uint256 storeUnits,uint256 uptimeUnits,uint256 callUnits,uint256 reputationUnits) pure returns (uint256)",
    "function usedReports(bytes32 reportHash) view returns (bool)",
    "function balanceOf(address account) view returns (uint256)",
    "function name() view returns (string)",
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)",
    "function reportSigner() view returns (address)",
  ];

  const DEFAULT_WEIGHTS = { relay: 5, store: 8, uptime: 1, call: 10, reputation: 3 };
  const UNIT_NAMES = Object.keys(DEFAULT_WEIGHTS);
  const MAX_UNITS = 1000000;
  const ADMIN_WALLET = "0xb8ae095350e8b141204b4bd61894be08efed54fc";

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
    unitsMode: "verified",
    verifiedUnits: { relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 },
    miningActive: false,
    miningStats: { solved: 0, gained: 0, startedAt: 0 },
  };

  const $ = (id) => document.getElementById(id);

  function short(address) {
    return address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
  }

  function updateRole() {
    const badge = $("roleBadge");
    if (!badge) return;
    if (!state.account) {
      badge.style.display = "none";
      return;
    }
    const isAdmin = state.account.toLowerCase() === ADMIN_WALLET;
    badge.textContent = isAdmin ? "Administrador" : "Usuario";
    badge.style.display = "inline-block";
  }

  function setMiningStatus(text) {
    const el = $("miningStatus");
    if (el) el.textContent = text;
  }

  function updateMiningButtons() {
    const start = $("startMiningBtn");
    const stop = $("stopMiningBtn");
    if (!start || !stop) return;
    start.disabled = !state.account || state.miningActive;
    stop.disabled = !state.miningActive;
    start.textContent = state.miningActive ? "Minando…" : "Iniciar minado";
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
    const original = (error && (error.shortMessage || error.message)) || String(error);
    const short = original.length > 160 ? original.slice(0, 160) + "…" : original;
    const generic = friendly === "No se pudo completar la operación.";
    setMessage(generic && short && short !== friendly ? friendly + " Detalle: " + short : friendly, "error");
    log("ERROR: " + friendly + "\nOriginal: " + original);
  }

  function weights() {
    return (state.config && state.config.weights) || DEFAULT_WEIGHTS;
  }

  function scoreOf(units) {
    const w = weights();
    return UNIT_NAMES.reduce((total, name) => total + units[name] * (w[name] || 0), 0);
  }

  const VERIFIED_IDS = {
    relay: "verifiedRelay",
    store: "verifiedStore",
    uptime: "verifiedUptime",
    call: "verifiedCall",
    reputation: "verifiedReputation",
  };

  function emptyUnits() {
    return { relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 };
  }

  function setVerifiedUnits(units) {
    state.verifiedUnits = { ...emptyUnits(), ...(units || {}) };
    for (const name of UNIT_NAMES) {
      const el = $(VERIFIED_IDS[name]);
      if (el) el.textContent = String(state.verifiedUnits[name] || 0);
    }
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
      state.unitsMode = config.unitsMode || "verified";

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
    const [pool, symbol, decimals, maxClaim, chainSigner] = await Promise.all([
      contract.rewardPool(),
      contract.symbol(),
      contract.decimals(),
      contract.maxRewardPerClaim(),
      contract.reportSigner(),
    ]);

    const warn = $("signerWarn");
    if (warn) {
      const localSigner = (config.reportSigner || "").toLowerCase();
      const remoteSigner = (chainSigner || "").toLowerCase();
      const mismatch = localSigner && remoteSigner && localSigner !== remoteSigner;
      warn.style.display = mismatch ? "block" : "none";
      warn.textContent = mismatch
        ? "Aviso: este servidor firma los cobros con " + short(config.reportSigner) +
          ", pero el contrato espera " + short(chainSigner) +
          ". Los cobros fallarán. Abre el dominio actualizado de la app antes de minar."
        : "";
    }
    const fmt = (value) => {
      const [int, dec] = ethers.formatUnits(value, decimals).split(".");
      const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      const trimmed = (dec || "").replace(/0+$/, "");
      return trimmed ? grouped + "," + trimmed : grouped;
    };
    const ticker = symbol.toUpperCase();
    $("pool").textContent = fmt(pool) + " " + ticker;
    $("maxClaim").textContent = fmt(maxClaim) + " " + ticker;
    try {
      const [gross, bpsDen, refBps, ownBps] = await Promise.all([
        contract.rewardFor(12, 10, 10, 10, 0),
        contract.BPS_DENOMINATOR(),
        contract.REFERRAL_BPS(),
        contract.OWNER_FEE_BPS(),
      ]);
      const paid = gross > maxClaim ? maxClaim : gross;
      const net = paid - (paid * refBps) / bpsDen - (paid * ownBps) / bpsDen;
      $("simTypical").textContent =
        "Simulación on-chain · 12/10/10/10 unidades → " +
        fmt(paid) + " PAYN brutos · " + fmt(net) + " netos";
    } catch {
      $("simTypical").textContent = "";
    }
    if (state.account) {
      const balance = await contract.balanceOf(state.account);
      $("walletPayn").textContent = ethers.formatUnits(balance, decimals) + " " + symbol;
    } else {
      $("walletPayn").textContent = "—";
    }
    log("Fondo on-chain: " + ethers.formatUnits(pool, decimals) + " " + symbol);
  }

  async function refreshEstimate() {
    const units = state.verifiedUnits;
    const score = scoreOf(units);
    $("score").textContent = String(score);
    if (score <= 0) {
      $("reward").textContent = "0 PAYN";
      return;
    }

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
    $("referralLink").value = referralUrl(state.account);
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
    if (!window.PayeerWallet) throw new Error("Módulo de wallet no disponible.");
    await window.PayeerWallet.ensureChain(provider, state.chainId);
  }

  async function loadVerifiedUnits() {
    if (!state.account) {
      setVerifiedUnits(emptyUnits());
      $("claimBtn").disabled = true;
      const info = $("unitsModeInfo");
      if (info) info.textContent = "Conecta tu wallet para ver tus unidades verificadas.";
      refreshEstimate();
      return;
    }
    try {
      const res = await fetch("/api/mining/units?user=" + encodeURIComponent(state.account));
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      setVerifiedUnits(data.units || {});
      const score = Number(data.score) || 0;
      const info = $("unitsModeInfo");
      if (info) {
        info.textContent = score > 0
          ? "Unidades verificadas por el servidor. Score: " + score + "."
          : "Sin unidades verificadas. El relé debe registrarlas antes de cobrar.";
      }
      $("claimBtn").disabled = score <= 0;
      refreshEstimate();
    } catch {
      setVerifiedUnits(emptyUnits());
      $("claimBtn").disabled = true;
      const info = $("unitsModeInfo");
      if (info) info.textContent = "No se pudieron cargar las unidades verificadas.";
      refreshEstimate();
    }
  }

  async function requestWorkChallenge() {
    const res = await fetch("/api/mining/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: state.account }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo iniciar el reto");
    return data;
  }

  async function solveWorkChallenge(challenge, difficulty) {
    const prefix = "0".repeat(difficulty);
    let nonce = 0;
    const started = performance.now();
    while (state.miningActive) {
      const hash = ethers.keccak256(ethers.toUtf8Bytes(challenge + ":" + nonce));
      if (hash.slice(2, 2 + difficulty) === prefix) {
        return { nonce: String(nonce), hash, ms: performance.now() - started };
      }
      nonce += 1;
      if ((nonce & 2047) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return null;
  }

  async function miningLoop() {
    while (state.miningActive) {
      try {
        const challenge = await requestWorkChallenge();
        if (!state.miningActive) break;
        setMiningStatus("Resolviendo reto " + challenge.sessionId.slice(0, 8) + "…");
        const solution = await solveWorkChallenge(challenge.challenge, challenge.difficulty);
        if (!solution || !state.miningActive) break;
        const res = await fetch("/api/mining/solve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user: state.account,
            sessionId: challenge.sessionId,
            nonce: solution.nonce,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "El servidor rechazó el reto");
        state.miningStats.solved += 1;
        state.miningStats.gained += Number(data.gained || 0);
        setVerifiedUnits(data.units);
        await refreshEstimate();
        setMiningStatus(
          "Minando · " +
            state.miningStats.solved +
            " retos · +" +
            state.miningStats.gained +
            " unidades call · " +
            Math.round(solution.ms) +
            " ms"
        );
        log("Reto verificado: +" + data.gained + " unidades call. Score " + data.score + ".");
        await new Promise((resolve) => setTimeout(resolve, 2700));
      } catch (error) {
        if (!state.miningActive) break;
        setMiningStatus("Minado en pausa: " + (error.message || error));
        log("Minado: " + (error.message || error));
        await new Promise((resolve) => setTimeout(resolve, 3500));
      }
    }
    updateMiningButtons();
  }

  function startMining() {
    if (!state.account) {
      setMessage("Conecta tu wallet para iniciar el minado.", "error");
      return;
    }
    if (state.miningActive) return;
    state.miningActive = true;
    state.miningStats = { solved: 0, gained: 0, startedAt: Date.now() };
    updateMiningButtons();
    setMiningStatus("Iniciando minado verificado…");
    log("Minado iniciado. Cada reto se verifica en el servidor.");
    void miningLoop();
  }

  function stopMining() {
    if (!state.miningActive) return;
    state.miningActive = false;
    updateMiningButtons();
    setMiningStatus("Minado detenido. Unidades ganadas: " + state.miningStats.gained + ".");
    log("Minado detenido.");
  }

  async function connectInjected(provider, preloadedAccounts) {
    const accounts = preloadedAccounts?.length
      ? preloadedAccounts
      : await provider.request({ method: "eth_requestAccounts" });
    if (!accounts || !accounts[0]) throw new Error("La wallet no devolvió ninguna cuenta.");

    state.rawProvider = provider;
    state.account = accounts[0];
    localStorage.removeItem(MANUAL_KEY);
    if ($("manualAddress")) $("manualAddress").value = accounts[0];
    if ($("manualInfo")) $("manualInfo").textContent = "";
    state.ethersProvider = new ethers.BrowserProvider(provider);
    state.signer = await state.ethersProvider.getSigner();

    $("walletAddr").textContent = short(state.account);
    $("connectBtn").textContent = short(state.account);
    updateRole();
    updateMiningButtons();
    log("Wallet conectada: " + state.account);

    await ensureChain(provider);
    await loadConfig();
    await loadVerifiedUnits();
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

  async function connectBraveWallet() {
    try {
      setMessage("");
      if (!window.PayeerWallet || !window.PayeerWallet.connectBrave) {
        throw new Error("Módulo de wallet no disponible.");
      }
      const { provider, account } = await window.PayeerWallet.connectBrave();
      await connectInjected(provider, [account]);
    } catch (error) {
      showError(error);
    }
  }

  async function connectWallet() {
    try {
      setMessage("");
      if (!window.PayeerWallet) throw new Error("Módulo de wallet no disponible.");
      const { provider, account } = await window.PayeerWallet.connect({
        walletConnectId: WC_PROJECT_ID,
      });
      await connectInjected(provider, [account]);
    } catch (error) {
      showError(error);
    }
  }

  async function cancelVoucher(reportHash) {
    if (!state.account || !reportHash) return;
    try {
      const res = await fetch("/api/mining/voucher/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: state.account, reportHash }),
      });
      const data = await res.json();
      if (res.ok && data.restored) {
        log("Cobro no completado: unidades restauradas.");
        await loadVerifiedUnits();
        await refreshEstimate();
      }
    } catch {
      // The pending voucher is restored automatically after it expires.
    }
  }

  async function claim() {
    let pendingVoucher = null;
    let txSent = false;
    try {
      setMessage("");
      if (!state.account) await connectWallet();
      if (!state.account) return;
      if (!state.rawProvider || !state.signer) {
        setMessage("Conecta MetaMask con la dirección " + short(state.account) + " para poder firmar el cobro.", "error");
        return;
      }
      const signerAddress = await state.signer.getAddress().catch(() => null);
      if (signerAddress && signerAddress.toLowerCase() !== state.account.toLowerCase()) {
        setMessage("MetaMask está con " + short(signerAddress) + " y la app usa " + short(state.account) + ". Cambia de cuenta o pega la dirección conectada.", "error");
        return;
      }

      const config = state.config && state.config.configured ? state.config : await loadConfig();
      if (!config.configured || !config.contract) {
        throw new Error("La minería on-chain no está configurada en el relé.");
      }

      const units = state.verifiedUnits;
      if (scoreOf(units) <= 0) {
        setMessage("El relé aún no ha registrado unidades verificadas para tu wallet.", "error");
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
        log(
          "La recompensa (" +
            ethers.formatUnits(reward, 18) +
            " PAYN) supera el tope por cobro (" +
            ethers.formatUnits(maxClaim, 18) +
            " PAYN). El servidor ajustará las unidades y dejará el resto para el próximo cobro."
        );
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
      pendingVoucher = voucher;
      log(
        "Vale firmado recibido. Caduca en " +
          Math.max(0, voucher.deadline - Math.floor(Date.now() / 1000)) +
          " s."
      );
      if (voucher.referralCreditPol) {
        log("Crédito de referido registrado: " + voucher.referralCreditPol + " POL.");
      }

      setMessage("Firmando el cobro en MetaMask…", "ok");
      const claimHash = voucher.reportHash || reportHash;
      const claimUnits = voucher.units || units;
      let tx;
      if (config.version === 2) {
        tx = await contract.claimMiningReward(
          claimHash,
          claimUnits.relay,
          claimUnits.store,
          claimUnits.uptime,
          claimUnits.call,
          claimUnits.reputation,
          voucher.referrer || ethers.ZeroAddress,
          voucher.deadline,
          voucher.signature
        );
      } else {
        tx = await contract.claimMiningReward(
          claimHash,
          claimUnits.relay,
          claimUnits.store,
          claimUnits.uptime,
          claimUnits.call,
          claimUnits.reputation,
          voucher.deadline,
          voucher.signature
        );
      }
      txSent = true;
      log("Transacción enviada: " + tx.hash);
      setMessage("Esperando confirmación en Polygon…", "ok");

      const receipt = await tx.wait();
      await cancelVoucher(claimHash);
      const chain = KNOWN_CHAINS[state.chainId];
      log(
        "Confirmada en el bloque " + receipt.blockNumber + ". Gas usado: " + receipt.gasUsed.toString()
      );
      if (chain) log("Explorador: " + chain.explorer + "/tx/" + receipt.hash);

      setMessage("Cobrado. Revisa tu wallet.", "ok");
      setVerifiedUnits(emptyUnits());
      await refreshOnChain();
      await loadVerifiedUnits();
      await refreshEstimate();
      await refreshStats();
      await refreshReferral();
    } catch (error) {
      if (pendingVoucher && !txSent) {
        await cancelVoucher(pendingVoucher.reportHash);
      }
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

  const MANUAL_KEY = "payn.manualAccount";
  const CANONICAL_BASE = "https://payeer-v9h9.onrender.com";

  // The invite must open the app on a domain that browsers do not block.
  function referralUrl(address) {
    const origin = location.origin;
    const usable = /^https:\/\//.test(origin) && !/localhost|127\.0\.0\.1|payeer\.vip/.test(origin);
    return (usable ? origin : CANONICAL_BASE) + "/mining?ref=" + address;
  }

  function readManualAddress() {
    try {
      return (localStorage.getItem(MANUAL_KEY) || "").trim();
    } catch {
      return "";
    }
  }

  async function applyManualAddress(raw, quiet) {
    const value = (raw || "").trim();
    if (!value) {
      if (!quiet) setMessage("Pega una dirección 0x… de 40 caracteres.", "error");
      return false;
    }
    if (!ethers.isAddress(value)) {
      if (!quiet) setMessage("Esa dirección no es válida: debe empezar por 0x y tener 40 caracteres.", "error");
      return false;
    }
    const address = ethers.getAddress(value);
    try {
      localStorage.setItem(MANUAL_KEY, address);
    } catch {
      // Storage can be blocked; the address still works for this session.
    }
    state.account = address;
    $("manualAddress").value = address;
    $("walletAddr").textContent = short(address) + " · manual";
    $("manualInfo").textContent = state.rawProvider
      ? "MetaMask está conectado con otra cuenta. Cambia a " + short(address) + " para poder cobrar."
      : "Modo consulta: ves balance y unidades de esta dirección. Para minar y cobrar, conecta MetaMask con ella.";
    updateRole();
    updateMiningButtons();
    try {
      await loadConfig();
      await loadVerifiedUnits();
      await refreshOnChain();
      await refreshEstimate();
      await refreshStats();
      await refreshReferral();
    } catch (error) {
      log("No se pudieron leer todos los datos: " + (error.shortMessage || error.message));
    }
    if (!quiet) {
      setMessage("Dirección cargada: " + short(address), "ok");
      log("Dirección manual: " + address);
    }
    return true;
  }

  const BRAVE_URL = "https://brave.com/download/";

  async function copyText(value, fieldId) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const field = $(fieldId);
      field.select();
      document.execCommand("copy");
    }
  }

  async function copyInvite() {
    const link = $("referralLink").value;
    if (!link) {
      setMessage("Conecta tu wallet o pega tu dirección para generar el link.", "error");
      return;
    }
    const text =
      "Abre la app con este link:\n" +
      link +
      "\n\nMina PAYN conmigo en Polygon.\n" +
      "🔐 Conecta solo en un navegador seguro. Descarga Brave Browser aquí:\n" +
      BRAVE_URL;
    await copyText(text, "referralLink");
    setMessage("Invitación copiada con los dos links. Sin premios ni promesas.", "ok");
    log("Invitación copiada: " + link);
  }

  async function copyPlainLink() {
    const link = $("referralLink").value;
    if (!link) {
      setMessage("Conecta tu wallet o pega tu dirección para generar el link.", "error");
      return;
    }
    await copyText(link, "referralLink");
    setMessage("Link de referido copiado, sin texto y sin premios.", "ok");
    log("Link copiado: " + link);
  }

  async function copyBraveLink() {
    await copyText(BRAVE_URL, "braveLink");
    setMessage("Link de Brave copiado: " + BRAVE_URL, "ok");
    log("Brave copiado: " + BRAVE_URL);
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
    $("braveBtn").addEventListener("click", connectBraveWallet);
    $("startMiningBtn").addEventListener("click", startMining);
    $("stopMiningBtn").addEventListener("click", stopMining);
    $("claimBtn").addEventListener("click", claim);
    $("importBtn").addEventListener("click", importToken);
    $("copyRefBtn").addEventListener("click", copyReferral);
    $("copyInviteBtn").addEventListener("click", copyInvite);
    $("copyPlainBtn").addEventListener("click", copyPlainLink);
    $("copyBraveBtn").addEventListener("click", copyBraveLink);
    $("braveLink").value = BRAVE_URL;
    $("manualBtn").addEventListener("click", () => applyManualAddress($("manualAddress").value));
    $("manualAddress").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyManualAddress($("manualAddress").value);
      }
    });
    $("refreshBtn").addEventListener("click", async () => {
      try {
        await loadConfig();
        await loadVerifiedUnits();
        await refreshOnChain();
        await refreshEstimate();
        await refreshStats();
        await refreshReferral();
      } catch (error) {
        showError(error);
      }
    });
    try {
      await loadConfig();
      await loadVerifiedUnits();
      await refreshOnChain();
      await refreshEstimate();
      await refreshStats();
      await refreshReferral();
    } catch (error) {
      showError(error);
    }

    if (window.PayeerWallet) {
      try {
        const restored = await window.PayeerWallet.restore();
        if (restored) await connectInjected(window.PayeerWallet.getProvider(), [restored]);
      } catch {
        // The user can still connect manually.
      }
    }

    if (!state.account) {
      const manual = readManualAddress();
      if (manual) await applyManualAddress(manual, true);
    }
  }

  init();
})();
