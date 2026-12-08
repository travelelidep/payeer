import { BaseProviderAdapter } from "./base.js";
import { PaymentIntent, CreatePaymentIntentParams, PaymentStatus, WebhookEvent, PaymentProvider } from "../core/types.js";

export class MockProvider extends BaseProviderAdapter {
  private intents: Map<string, PaymentIntent> = new Map();
  private delay: number;
  private shouldSucceed: boolean;
  
  constructor(config: { delay?: number; shouldSucceed?: boolean } = {}) {
    super("mock");
    this.delay = config.delay || 100;
    this.shouldSucceed = config.shouldSucceed !== false;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    await this.simulateDelay();
    
    const intent: PaymentIntent = {
      id: this.generateId("pi_mock"),
      amount: params.amount,
      currency: params.currency,
      provider: "mock",
      status: "pending",
      metadata: params.metadata,
      clientSecret: "mock_secret_" + this.generateId("secret"),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    
    this.intents.set(intent.id, intent);
    return intent;
  }
  
  async confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    await this.simulateDelay();
    
    const intent = this.intents.get(paymentIntentId);
    if (!intent) {
      throw new Error("Payment intent " + paymentIntentId + " not found");
    }
    
    intent.status = this.shouldSucceed ? "succeeded" : "failed";
    intent.updatedAt = new Date();
    this.intents.set(paymentIntentId, intent);
    
    return intent;
  }
  
  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    await this.simulateDelay();
    
    const intent = this.intents.get(paymentIntentId);
    if (!intent) {
      throw new Error("Payment intent " + paymentIntentId + " not found");
    }
    
    intent.status = "canceled";
    intent.updatedAt = new Date();
    this.intents.set(paymentIntentId, intent);
    
    return intent;
  }
  
  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const intent = this.intents.get(paymentIntentId);
    if (!intent) {
      throw new Error("Payment intent " + paymentIntentId + " not found");
    }
    return intent;
  }
  
  async handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent> {
    let data: unknown = payload;
    if (typeof payload === "string") {
      try {
        data = JSON.parse(payload);
      } catch {
        data = payload;
      }
    }

    return {
      type: "mock.event",
      data,
      provider: "mock",
      timestamp: new Date(),
    };
  }
  
  private async simulateDelay(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, this.delay));
  }
}