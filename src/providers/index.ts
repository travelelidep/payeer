import { PaymentProviderConfig, PaymentProvider, ProviderAdapter } from "../core/types.js";
import { MockProvider } from "./mock.js";
import { StripeProvider } from "./stripe.js";
import { OrcaProvider } from "./orca.js";
import { CircleProvider } from "./circle.js";
import { BTCPayProvider } from "./btcpay.js";

export class ProviderFactory {
  static createProvider(provider: PaymentProvider, config: PaymentProviderConfig): ProviderAdapter {
    switch (provider) {
      case "mock":
        return new MockProvider(config.mock);
      
      case "stripe":
        if (!config.stripe?.secretKey) {
          throw new Error("Stripe secret key is required");
        }
        return new StripeProvider(config.stripe);
      
      case "orca":
        if (!config.orca?.apiKey) {
          throw new Error("OrcaRail API key is required");
        }
        return new OrcaProvider(config.orca);
      
      case "circle":
        if (!config.circle?.apiKey) {
          throw new Error("Circle API key is required");
        }
        return new CircleProvider(config.circle);
      
      case "btcpay":
        if (!config.btcpay?.url || !config.btcpay?.apiKey || !config.btcpay?.storeId) {
          throw new Error("BTCPay Server URL, API key, and Store ID are required");
        }
        return new BTCPayProvider(config.btcpay);
      
      default:
        throw new Error("Unknown provider: " + provider);
    }
  }
  
  static getAvailableProviders(config: PaymentProviderConfig): PaymentProvider[] {
    const providers: PaymentProvider[] = [];
    
    if (config.mock) providers.push("mock");
    if (config.stripe?.secretKey) providers.push("stripe");
    if (config.orca?.apiKey) providers.push("orca");
    if (config.circle?.apiKey) providers.push("circle");
    if (config.btcpay?.url && config.btcpay?.apiKey && config.btcpay?.storeId) providers.push("btcpay");
    
    return providers;
  }
}