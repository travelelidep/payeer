import axios from "axios";
import { BaseProviderAdapter } from "./base.js";
import { PaymentIntent, CreatePaymentIntentParams, PaymentStatus, WebhookEvent, PaymentProvider } from "../core/types.js";

interface CirclePaymentIntent {
  id: string;
  amount: number;
  currency: string;
  status: string;
  clientSecret: string;
  metadata?: Record<string, string>;
  createTime: string;
  updateTime: string;
}

export class CircleProvider extends BaseProviderAdapter {
  private client: ReturnType<typeof axios.create>;
  private entitySecret?: string;
  
  constructor(config: { apiKey: string; entitySecret?: string; baseUrl?: string }) {
    super("circle");
    this.client = axios.create({
      baseURL: config.baseUrl || "https://api.circle.com/v1/w3s",
      headers: {
        "Authorization": "Bearer " + config.apiKey,
        "Content-Type": "application/json",
      },
    });
    this.entitySecret = config.entitySecret;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const response = await this.client.post<{ data: CirclePaymentIntent }>("/developer/transactions", {
      amounts: [params.amount.toFixed(2)],
      currency: params.currency.toUpperCase(),
      metadata: params.metadata,
      feeLevel: "MEDIUM",
    });
    
    return this.mapCircleIntent(response.data.data);
  }
  
  async confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.post<{ data: CirclePaymentIntent }>("/developer/transactions/" + paymentIntentId + "/confirm");
    return this.mapCircleIntent(response.data.data);
  }
  
  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.post<{ data: CirclePaymentIntent }>("/developer/transactions/" + paymentIntentId + "/cancel");
    return this.mapCircleIntent(response.data.data);
  }
  
  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.get<{ data: CirclePaymentIntent }>("/developer/transactions/" + paymentIntentId);
    return this.mapCircleIntent(response.data.data);
  }
  
  async handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent> {
    return {
      type: "circle.event",
      data: payload,
      provider: "circle",
      timestamp: new Date(),
    };
  }
  
  private mapCircleIntent(circleIntent: CirclePaymentIntent): PaymentIntent {
    return {
      id: circleIntent.id,
      amount: circleIntent.amount,
      currency: circleIntent.currency,
      provider: "circle",
      status: this.mapStatus(circleIntent.status.toLowerCase()),
      metadata: circleIntent.metadata,
      clientSecret: circleIntent.clientSecret,
      createdAt: new Date(circleIntent.createTime),
      updatedAt: new Date(circleIntent.updateTime),
    };
  }
}