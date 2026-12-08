import { PaymentGatewayConfig, PaymentProviderConfig, PaymentProvider } from "./core/types.js";
import { PaymentGateway } from "./core/gateway.js";

let gatewayInstance: PaymentGateway | null = null;

export function createGateway(config?: Partial<PaymentGatewayConfig>): PaymentGateway {
  const fullConfig = loadConfig(config);
  gatewayInstance = new PaymentGateway(fullConfig);
  return gatewayInstance;
}

export function getGateway(): PaymentGateway {
  if (!gatewayInstance) {
    throw new Error("Gateway not initialized. Call createGateway() first.");
  }
  return gatewayInstance;
}

function loadConfig(overrides?: Partial<PaymentGatewayConfig>): PaymentGatewayConfig {
  // Demo mode is opt-in: only enabled when explicitly requested.
  const demoMode = overrides?.demoMode ?? process.env.DEMO_MODE === "true";
  
  const providers: PaymentProviderConfig = {
    stripe: process.env.STRIPE_SECRET_KEY ? {
      secretKey: process.env.STRIPE_SECRET_KEY,
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "",
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    } : undefined,
    orca: process.env.ORCA_API_KEY ? {
      apiKey: process.env.ORCA_API_KEY,
      webhookSecret: process.env.ORCA_WEBHOOK_SECRET,
      baseUrl: process.env.ORCA_BASE_URL,
    } : undefined,
    circle: process.env.CIRCLE_API_KEY ? {
      apiKey: process.env.CIRCLE_API_KEY,
      entitySecret: process.env.CIRCLE_ENTITY_SECRET,
      webhookSecret: process.env.CIRCLE_WEBHOOK_SECRET,
      baseUrl: process.env.CIRCLE_BASE_URL,
    } : undefined,
    btcpay: (process.env.BTCPAY_URL && process.env.BTCPAY_API_KEY && process.env.BTCPAY_STORE_ID) ? {
      url: process.env.BTCPAY_URL,
      apiKey: process.env.BTCPAY_API_KEY,
      storeId: process.env.BTCPAY_STORE_ID,
      webhookSecret: process.env.BTCPAY_WEBHOOK_SECRET,
    } : undefined,
  };
  
  const defaultProvider = (process.env.DEFAULT_PROVIDER as PaymentProvider) ||
    (demoMode ? "mock" : "stripe");
  
  // The mock provider simulates money and must never be available outside demo mode.
  if (demoMode) {
    providers.mock = {
      delay: parseInt(process.env.MOCK_DELAY || "100"),
      shouldSucceed: process.env.MOCK_SHOULD_SUCCEED !== "false",
    };
  }

  return {
    defaultProvider,
    providers,
    demoMode,
    ...overrides,
  };
}

export { PaymentGateway } from "./core/gateway.js";
export * from "./core/types.js";