(function () {
  "use strict";

  const LP_TOKEN = "0x73A4961eFcEFc266879d865692e24E2287670bda";
  const READ_RPC = "https://polygon-bor-rpc.publicnode.com";
  const ARTIFACT_URL = "/liquidity-lock.json";
  const STORAGE_KEY = "payn.lock.address";

  const ERC20_ABI = [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)",
  ];
  const LOCK_READ_ABI = [
    "function lockedAmount() view returns (uint256)",
    "function unlockTime() view returns (uint256)",
    "function released() view returns (bool)",
    "function beneficiary() view returns (address)",
  ];

  const state = { account: null, provider: null, artifact: null };

  function applyQueryLock() {
    try {
      const params = new URLSearchParams(location.search);
      const value = params.get("address") || params.get("lock");
      if (value && /^0x[0-9a-fA-F]{40}$/.test(value)) {
        localStorage.setItem(STORAGE_KEY, value);
      }
    } catch {
      // Ignore malformed query strings.
    }
  }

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

  async function loadArtifact() {
    if (state.artifact) return state.artifact;
    const res = await fetch(ARTIFACT_URL, { cache: "no-store" });
    if (!res.ok) throw new Error("No se pudo cargar el artefacto del locker.");
    state.artifact = await res.json();
    return state.artifact;
  }

  async function isContract(address) {
    if (!address) return false;
    try {
      const code = await readProvider().getCode(address);
      return code && code !== "0x";
    } catch {
      return false;
    }
  }

  async function refresh() {
    const lockAddress = localStorage.getItem(STORAGE_KEY) || "";
    $("lockAddress").textContent = lockAddress ? short(lockAddress) : "—";
    $("lockedAmount").textContent = "—";
    $("unlockInfo").textContent = "—";

    if (lockAddress && (await isContract(lockAddress))) {
      try {
        const lock = new ethers.Contract(lockAddress, LOCK_READ_ABI, readProvider());
        const [amount, unlockTime, released, beneficiary] = await Promise.all([
          lock.lockedAmount(),
          lock.unlockTime(),
          lock.released(),
          lock.beneficiary(),
        ]);
        $("lockedAmount").textContent = ethers.formatEther(amount) + " LP";
        $("unlockInfo").textContent =
          new Date(Number(unlockTime) * 1000).toLocaleString() + (released ? " (liberado)" : "");
        $("lockAddress").innerHTML =
          '<a href="https://polygonscan.com/address/' +
          lockAddress +
          '" target="_blank" rel="noopener">' +
          short(lockAddress) +
          "</a>";
        if (state.account && beneficiary.toLowerCase() !== state.account.toLowerCase()) {
          setStatus("Atención: el beneficiary del lock no es esta wallet.", "error");
        }
      } catch (error) {
        log("No se pudo leer el lock: " + (error.message || error));
      }
    }

    if (!state.account || !state.provider) {
      $("lpBalance").textContent = "—";
      return;
    }

    try {
      const provider = new ethers.BrowserProvider(state.provider);
      const lp = new ethers.Contract(LP_TOKEN, ERC20_ABI, provider);
      const balance = await lp.balanceOf(state.account);
      $("lpBalance").textContent = ethers.formatEther(balance) + " LP";
    } catch (error) {
      $("lpBalance").textContent = "—";
      log("No se pudo leer el saldo LP: " + (error.message || error));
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
      setStatus("Wallet conectada.", "ok");
      log("Wallet conectada: " + state.account);
      await refresh();
    } catch (error) {
      setStatus(error.message || String(error), "error");
      log("ERROR: " + (error.message || error));
    }
  }

  function parseUnlockTime() {
    const value = $("unlockDate").value;
    if (!value) throw new Error("Selecciona una fecha de desbloqueo.");
    const timestamp = Math.floor(new Date(value + "T00:00:00Z").getTime() / 1000);
    if (!Number.isFinite(timestamp) || timestamp <= Math.floor(Date.now() / 1000)) {
      throw new Error("La fecha de desbloqueo debe ser futura.");
    }
    return timestamp;
  }

  async function lockLp() {
    try {
      if (!state.account) await connect();
      if (!state.account) return;
      await window.PayeerWallet.ensureChain(state.provider, 137);
      const artifact = await loadArtifact();
      const unlockTime = parseUnlockTime();
      const browserProvider = new ethers.BrowserProvider(state.provider);
      const signer = await browserProvider.getSigner();
      const lp = new ethers.Contract(LP_TOKEN, ERC20_ABI, signer);
      const balance = await lp.balanceOf(state.account);
      if (balance <= 0n) throw new Error("No tienes LP en esta wallet.");

      const raw = String($("lpAmount").value || "max").trim().toLowerCase();
      let amount;
      try {
        amount = raw === "max" || raw === "" ? balance : ethers.parseEther(raw.replace(",", "."));
      } catch {
        throw new Error("Cantidad LP inválida. Escribe max o un número como 999.999.");
      }
      if (amount <= 0n) throw new Error("La cantidad debe ser mayor que cero.");
      if (amount > balance) throw new Error("No tienes suficiente LP.");

      let lockAddress = localStorage.getItem(STORAGE_KEY) || "";
      if (lockAddress && !(await isContract(lockAddress))) {
        lockAddress = "";
        localStorage.removeItem(STORAGE_KEY);
      }

      if (!lockAddress) {
        setStatus("Desplegando el contrato de bloqueo…", "ok");
        const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer);
        const lock = await factory.deploy(LP_TOKEN, state.account, unlockTime);
        log("deploy: " + lock.deploymentTransaction().hash);
        await lock.waitForDeployment();
        lockAddress = await lock.getAddress();
        localStorage.setItem(STORAGE_KEY, lockAddress);
        log("Locker desplegado: " + lockAddress);
        setStatus("Locker desplegado. Aprobando LP…", "ok");
      } else {
        log("Reutilizando locker: " + lockAddress);
      }

      const allowance = await lp.allowance(state.account, lockAddress);
      if (allowance < amount) {
        setStatus("Aprobando LP en MetaMask…", "ok");
        const approveTx = await lp.approve(lockAddress, amount);
        log("approve: " + approveTx.hash);
        await approveTx.wait();
        log("LP aprobados.");
      }

      setStatus("Firmando el bloqueo en MetaMask…", "ok");
      const lock = new ethers.Contract(lockAddress, artifact.abi, signer);
      const tx = await lock.lock(amount);
      log("lock: " + tx.hash);
      log("Polygonscan: https://polygonscan.com/tx/" + tx.hash);
      setStatus("Esperando confirmación…", "ok");
      const receipt = await tx.wait();
      setStatus("LP bloqueados en el bloque " + receipt.blockNumber + ".", "ok");
      log("Confirmado: https://polygonscan.com/tx/" + receipt.hash);
      await refresh();
    } catch (error) {
      const raw = error.shortMessage || error.message || String(error);
      const rejected = error.code === "ACTION_REJECTED" || /user rejected|rechaz/i.test(raw);
      const message = rejected
        ? "Rechazaste la transacción en MetaMask. Vuelve a pulsar «Bloquear LP» y confirma."
        : raw;
      setStatus(message, "error");
      log("ERROR: " + message);
      await refresh();
    }
  }

  function newLock() {
    if (!confirm("¿Crear un locker nuevo? El locker actual seguirá existiendo y no se puede modificar.")) {
      return;
    }
    localStorage.removeItem(STORAGE_KEY);
    setStatus("Se creará un locker nuevo en el próximo bloqueo.", "ok");
    log("Locker nuevo preparado.");
    refresh();
  }

  applyQueryLock();
  $("connectBtn").addEventListener("click", connect);
  $("lockBtn").addEventListener("click", lockLp);
  $("newLockBtn").addEventListener("click", newLock);
  refresh();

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
