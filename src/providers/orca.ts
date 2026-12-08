import axios from "axios";
import { BaseProviderAdapter } from "./base.js";
import { PaymentIntent, CreatePaymentIntentParams, PaymentStatus, WebhookEvent, PaymentProvider } from "../core/types.js";

interface OrcaPaymentIntent {
  id: string;
  amount: number;
  currency: string;
  status: string;
  client_secret: string;
  metadata?: Record<string, string>;
  created_at: number;
  updated_at: number;
}

export class OrcaProvider extends BaseProviderAdapter {
  private client: ReturnType<typeof axios.create>;
  private webhookSecret?: string;
  
  constructor(config: { apiKey: string; webhookSecret?: string; baseUrl?: string }) {
    super("orca");
    this.client = axios.create({
      baseURL: config.baseUrl || "https://api.orcarail.com/v1",
      headers: {
        "Authorization": "Bearer " + config.apiKey,
        "Content-Type": "application/json",
      },
    });
    this.webhookSecret = config.webhookSecret;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const response = await this.client.post<OrcaPaymentIntent>("/payment_intents", {
      amount: Math.round(params.amount * 100),
      currency: params.currency.toLowerCase(),
      metadata: params.metadata,
      payment_method_types: ["crypto", "stablecoin"],
    });
    
    return this.mapOrcaIntent(response.data);
  }
  
  async confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.post<OrcaPaymentIntent>("/payment_intents/" + paymentIntentId + "/confirm");
    return this.mapOrcaIntent(response.data);
  }
  
  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.post<OrcaPaymentIntent>("/payment_intents/" + paymentIntentId + "/cancel");
    return this.mapOrcaIntent(response.data);
  }
  
  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.get<OrcaPaymentIntent>("/payment_intents/" + paymentIntentId);
    return this.mapOrcaIntent(response.data);
  }
  
  async handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent> {
    if (!this.webhookSecret) {
      throw new Error("OrcaRail webhook secret not configured");
    }
    if (!this.verifyHmacSha256(payload, signature, this.webhookSecret, "hex")) {
      throw new Error("Invalid OrcaRail webhook signature");
    }

    let data: unknown;
    try {
      data = typeof payload === "string" ? JSON.parse(payload) : payload;
    } catch {
      throw new Error("Invalid OrcaRail webhook payload");
    }

    return {
      type: (data as { type?: string })?.type || "orca.event",
      data,
      provider: "orca",
      timestamp: new Date(),
    };
  }
  
  private mapOrcaIntent(orcaIntent: OrcaPaymentIntent): PaymentIntent {
    return {
      id: orcaIntent.id,
      amount: orcaIntent.amount / 100,
      currency: orcaIntent.currency.toUpperCase(),
      provider: "orca",
      status: this.mapStatus(orcaIntent.status),
      metadata: orcaIntent.metadata,
      clientSecret: orcaIntent.client_secret,
      createdAt: new Date(orcaIntent.created_at),
      updatedAt: new Date(orcaIntent.updated_at),
    };
  }
}