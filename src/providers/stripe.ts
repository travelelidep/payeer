import Stripe from "stripe";
import { BaseProviderAdapter } from "./base.js";
import { PaymentIntent, CreatePaymentIntentParams, PaymentStatus, WebhookEvent, PaymentProvider } from "../core/types.js";

export class StripeProvider extends BaseProviderAdapter {
  private stripe: Stripe;
  private webhookSecret?: string;
  
  constructor(config: { secretKey: string; publishableKey: string; webhookSecret?: string }) {
    super("stripe");
    this.stripe = new Stripe(config.secretKey, {
      apiVersion: "2024-06-20",
      typescript: true,
    });
    this.webhookSecret = config.webhookSecret;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const stripeIntent = await this.stripe.paymentIntents.create({
      amount: Math.round(params.amount * 100),
      currency: params.currency.toLowerCase(),
      metadata: params.metadata,
      automatic_payment_methods: {
        enabled: true,
      },
    });
    
    return this.mapStripeIntent(stripeIntent);
  }
  
  async confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const stripeIntent = await this.stripe.paymentIntents.confirm(paymentIntentId);
    return this.mapStripeIntent(stripeIntent);
  }
  
  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const stripeIntent = await this.stripe.paymentIntents.cancel(paymentIntentId);
    return this.mapStripeIntent(stripeIntent);
  }
  
  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const stripeIntent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    return this.mapStripeIntent(stripeIntent);
  }
  
  async handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent> {
    if (!this.webhookSecret) {
      throw new Error("Webhook secret not configured");
    }
    
    const raw = typeof payload === "string" || Buffer.isBuffer(payload)
      ? payload
      : JSON.stringify(payload);

    const event = this.stripe.webhooks.constructEvent(raw, signature, this.webhookSecret);
    
    return {
      type: event.type,
      data: event.data.object,
      provider: "stripe",
      timestamp: new Date(event.created * 1000),
    };
  }
  
  private mapStripeIntent(stripeIntent: Stripe.PaymentIntent): PaymentIntent {
    return {
      id: stripeIntent.id,
      amount: stripeIntent.amount / 100,
      currency: stripeIntent.currency.toUpperCase(),
      provider: "stripe",
      status: this.mapStatus(stripeIntent.status),
      metadata: stripeIntent.metadata as Record<string, string>,
      clientSecret: stripeIntent.client_secret || undefined,
      createdAt: new Date(stripeIntent.created * 1000),
      updatedAt: new Date(),
    };
  }
}