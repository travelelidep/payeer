(function () {
  "use strict";

  if (window.PayeerWallet) return;

  const STORAGE_KEY = "payeer.wallet.account";
  const CHAINS = {
    137: {
      name: "Polygon",
      symbol: "POL",
      rpc: ["https://polygon-bor-rpc.publicnode.com"],
      explorer: "https://polygonscan.com",
    },
    80002: {
      name: "Polygon Amoy",
      symbol: "POL",
      rpc: ["https://polygon-amoy-bor-rpc.publicnode.com"],
      explorer: "https://amoy.polygonscan.com",
    },
  };

  const state = { account: null, provider: null };

  function isAddress(value) {
    return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
  }

  function short(address) {
    return address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
  }

  function setSession(provider, account) {
    if (!isAddress(account)) throw new Error("La wallet no devolvió una dirección válida.");
    state.provider = provider || state.provider;
    state.account = account;
    try {
      localStorage.setItem(STORAGE_KEY, account);
    } catch {}
    return account;
  }

  function clearSession() {
    state.account = null;
    state.provider = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector('script[src="' + src + '"]')) return resolve();
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error("No se pudo cargar " + src));
      document.head.appendChild(script);
    });
  }

  async function connectInjected(provider) {
    const accounts = await provider.request({ method: "eth_requestAccounts" });
    if (!accounts || !accounts[0]) throw new Error("La wallet no devolvió ninguna cuenta.");
    return setSession(provider, accounts[0]);
  }

  async function connectMetaMaskSDK() {
    const mod = await import("https://esm.sh/@metamask/sdk@0.34.0?bundle");
    const MetaMaskSDK = mod.MetaMaskSDK || mod.default;
    if (!MetaMaskSDK) throw new Error("MetaMask SDK no está disponible.");
    const sdk = new MetaMaskSDK({
      dappMetadata: { name: "PAYN Nexus", url: window.location.origin },
      readonlyRPCMap: { "0x89": "https://polygon-bor-rpc.publicnode.com" },
      extensionOnly: false,
      checkInstallationImmediately: false,
      useDeeplink: true,
      headless: false,
      enableAnalytics: false,
    });
    const accounts = await sdk.connect();
    const provider = sdk.getProvider();
    if (!provider) throw new Error("MetaMask no devolvió un proveedor.");
    if (!accounts || !accounts[0]) {
      const requested = await provider.request({ method: "eth_requestAccounts" });
      return setSession(provider, requested[0]);
    }
    return setSession(provider, accounts[0]);
  }

  async function connectWalletConnect(projectId) {
    await loadScript(
      "https://cdn.jsdelivr.net/npm/@walletconnect/ethereum-provider@2/dist/index.umd.min.js"
    );
    const EthereumProvider = window.EthereumProvider;
    if (!EthereumProvider) throw new Error("WalletConnect no está disponible.");
    const provider = await EthereumProvider.init({
      projectId,
      chains: [137],
      optionalChains: [137],
      showQrModal: true,
    });
    await provider.enable();
    const accounts = provider.accounts || [];
    if (!accounts[0]) throw new Error("WalletConnect no devolvió ninguna cuenta.");
    return setSession(provider, accounts[0]);
  }

  function findBraveProvider() {
    const injected = window.ethereum;
    const list = injected && Array.isArray(injected.providers) ? injected.providers : [injected].filter(Boolean);
    return list.find((candidate) => candidate && candidate.isBraveWallet) || null;
  }

  async function connectBrave() {
    const provider = findBraveProvider();
    if (!provider) {
      throw new Error(
        "Brave Wallet no está disponible aquí. Abre la app en Brave Browser (brave.com/download) y activa la wallet."
      );
    }
    const account = await connectInjected(provider);
    return { provider, account };
  }

  async function connect(options) {
    const opts = options || {};
    const injected = window.ethereum || window.BinanceChain;
    if (injected) {
      const account = await connectInjected(injected);
      return { provider: injected, account };
    }
    if (opts.walletConnectId) {
      const account = await connectWalletConnect(opts.walletConnectId);
      return { provider: state.provider, account };
    }
    const account = await connectMetaMaskSDK();
    return { provider: state.provider, account };
  }

  async function restore() {
    const injected = window.ethereum || window.BinanceChain;
    if (!injected) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isAddress(saved || "")) {
          state.account = saved;
          return saved;
        }
      } catch {}
      return null;
    }
    try {
      const accounts = await injected.request({ method: "eth_accounts" });
      if (accounts && accounts[0]) {
        setSession(injected, accounts[0]);
        return state.account;
      }
    } catch {}
    return null;
  }

  async function ensureChain(provider, chainId) {
    if (!provider) throw new Error("No hay wallet conectada.");
    const target = "0x" + Number(chainId).toString(16);
    const current = await provider.request({ method: "eth_chainId" });
    if (String(current).toLowerCase() === target.toLowerCase()) return;

    const chain = CHAINS[chainId];
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: target }],
      });
    } catch (error) {
      if (error && (error.code === 4902 || error.code === -32603)) {
        if (!chain) throw new Error("Red desconocida: " + chainId);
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

  window.PayeerWallet = {
    connect,
    connectBrave,
    restore,
    ensureChain,
    setSession,
    clearSession,
    getAccount: () => state.account,
    getProvider: () => state.provider,
    short,
    isAddress,
    CHAINS,
  };
})();
