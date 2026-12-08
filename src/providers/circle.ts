import axios from "axios";
import { createPublicKey, createVerify, KeyObject } from "crypto";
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
  private publicKeyCache = new Map<string, KeyObject>();
  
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
  
  async handleWebhook(payload: unknown, signature: string, keyId?: string): Promise<WebhookEvent> {
    if (!signature) {
      throw new Error("Missing Circle webhook signature");
    }
    if (!keyId) {
      throw new Error("Missing Circle webhook key id");
    }

    const publicKey = await this.getPublicKey(keyId);
    const verifier = createVerify("SHA256");
    verifier.update(this.rawBody(payload));
    verifier.end();

    if (!verifier.verify(publicKey, Buffer.from(signature, "base64"))) {
      throw new Error("Invalid Circle webhook signature");
    }

    let data: unknown;
    try {
      data = typeof payload === "string" ? JSON.parse(payload) : payload;
    } catch {
      throw new Error("Invalid Circle webhook payload");
    }

    const typed = data as { notificationType?: string; type?: string };
    return {
      type: typed?.notificationType || typed?.type || "circle.event",
      data,
      provider: "circle",
      timestamp: new Date(),
    };
  }

  private async getPublicKey(keyId: string): Promise<KeyObject> {
    const cached = this.publicKeyCache.get(keyId);
    if (cached) return cached;

    const response = await this.client.get<{ data: { publicKey?: string } }>(
      "https://api.circle.com/v2/notifications/publicKey/" + encodeURIComponent(keyId)
    );
    const rawKey = response.data?.data?.publicKey;
    if (typeof rawKey !== "string") {
      throw new Error("Invalid Circle public key response");
    }

    const lines = rawKey.match(/.{1,64}/g) || [];
    const key = createPublicKey(
      "-----BEGIN PUBLIC KEY-----\n" + lines.join("\n") + "\n-----END PUBLIC KEY-----"
    );
    this.publicKeyCache.set(keyId, key);
    return key;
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