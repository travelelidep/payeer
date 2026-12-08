import { PaymentGatewayConfig, PaymentProvider, PaymentIntent, CreatePaymentIntentParams, WebhookEvent, ProviderAdapter } from "./types.js";
import { ProviderFactory } from "../providers/index.js";

export class PaymentGateway {
  private config: PaymentGatewayConfig;
  private providers: Map<PaymentProvider, ProviderAdapter> = new Map();
  private defaultProvider: PaymentProvider;
  
  constructor(config: PaymentGatewayConfig) {
    this.config = config;
    this.defaultProvider = config.defaultProvider;
    this.initializeProviders();
  }
  
  private initializeProviders(): void {
    const availableProviders = ProviderFactory.getAvailableProviders(this.config.providers);
    
    for (const provider of availableProviders) {
      try {
        const adapter = ProviderFactory.createProvider(provider, this.config.providers);
        this.providers.set(provider, adapter);
      } catch (error) {
        console.warn("Failed to initialize provider " + provider + ":", error);
      }
    }
    
    if (this.providers.size === 0) {
      throw new Error("No payment providers configured");
    }
    
    if (!this.providers.has(this.defaultProvider)) {
      const firstProvider = this.providers.keys().next().value;
      if (firstProvider) {
        this.defaultProvider = firstProvider;
        console.warn("Default provider not available, using " + this.defaultProvider);
      }
    }
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const provider = params.provider || this.defaultProvider;
    const adapter = this.providers.get(provider);
    
    if (!adapter) {
      throw new Error("Provider " + provider + " not available");
    }
    
    return adapter.createPaymentIntent(params);
  }
  
  async confirmPaymentIntent(paymentIntentId: string, provider?: PaymentProvider): Promise<PaymentIntent> {
    const adapter = await this.getProviderForIntent(paymentIntentId, provider);
    return adapter.confirmPaymentIntent(paymentIntentId);
  }
  
  async cancelPaymentIntent(paymentIntentId: string, provider?: PaymentProvider): Promise<PaymentIntent> {
    const adapter = await this.getProviderForIntent(paymentIntentId, provider);
    return adapter.cancelPaymentIntent(paymentIntentId);
  }
  
  async getPaymentIntent(paymentIntentId: string, provider?: PaymentProvider): Promise<PaymentIntent> {
    const adapter = await this.getProviderForIntent(paymentIntentId, provider);
    return adapter.getPaymentIntent(paymentIntentId);
  }
  
  async handleWebhook(provider: PaymentProvider, payload: unknown, signature: string, keyId?: string): Promise<WebhookEvent> {
    const adapter = this.providers.get(provider);
    if (!adapter) {
      throw new Error("Provider " + provider + " not available for webhook");
    }
    return adapter.handleWebhook(payload, signature, keyId);
  }
  
  private async getProviderForIntent(paymentIntentId: string, provider?: PaymentProvider): Promise<ProviderAdapter> {
    if (provider) {
      const adapter = this.providers.get(provider);
      if (!adapter) {
        throw new Error("Provider " + provider + " not available");
      }
      return adapter;
    }
    
    // Try to find the provider by checking each one
    for (const [prov, adapter] of this.providers) {
      try {
        await adapter.getPaymentIntent(paymentIntentId);
        return adapter;
      } catch {
        // Continue to next provider
      }
    }
    
    throw new Error("Payment intent " + paymentIntentId + " not found in any provider");
  }
  
  getAvailableProviders(): PaymentProvider[] {
    return Array.from(this.providers.keys());
  }
  
  getDefaultProvider(): PaymentProvider {
    return this.defaultProvider;
  }
  
  isDemoMode(): boolean {
    return this.config.demoMode;
  }
}