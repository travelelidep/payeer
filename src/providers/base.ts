import { ProviderAdapter, PaymentIntent, CreatePaymentIntentParams, PaymentProvider, WebhookEvent, PaymentStatus } from "../core/types.js";

export abstract class BaseProviderAdapter implements ProviderAdapter {
  protected provider: PaymentProvider;
  
  constructor(provider: PaymentProvider) {
    this.provider = provider;
  }
  
  abstract createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent>;
  abstract confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  abstract cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  abstract handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent>;
  abstract getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  
  protected generateId(prefix: string): string {
    return prefix + "_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
  }
  
  protected mapStatus(status: string): PaymentStatus {
    const statusMap: Record<string, PaymentStatus> = {
      "pending": "pending",
      "processing": "processing",
      "succeeded": "succeeded",
      "failed": "failed",
      "canceled": "canceled",
      "requires_action": "requires_action",
      "requires_capture": "processing",
    };
    return statusMap[status] || "pending";
  }
}