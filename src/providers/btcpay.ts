import axios from "axios";
import { BaseProviderAdapter } from "./base.js";
import { PaymentIntent, CreatePaymentIntentParams, PaymentStatus, WebhookEvent, PaymentProvider } from "../core/types.js";

interface BTCPayInvoice {
  id: string;
  amount: number;
  currency: string;
  status: string;
  metadata?: Record<string, string>;
  createdTime: string;
  expirationTime: string;
}

export class BTCPayProvider extends BaseProviderAdapter {
  private client: ReturnType<typeof axios.create>;
  private storeId: string;
  private webhookSecret?: string;
  
  constructor(config: { url: string; apiKey: string; storeId: string; webhookSecret?: string }) {
    super("btcpay");
    this.client = axios.create({
      baseURL: config.url + "/api/v1/stores/" + config.storeId,
      headers: {
        "Authorization": "token " + config.apiKey,
        "Content-Type": "application/json",
      },
    });
    this.storeId = config.storeId;
    this.webhookSecret = config.webhookSecret;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const response = await this.client.post<BTCPayInvoice>("/invoices", {
      amount: params.amount,
      currency: params.currency.toUpperCase(),
      metadata: {
        ...params.metadata,
        provider: "btcpay",
      },
      notificationURL: params.returnUrl,
      redirectURL: params.returnUrl,
    });
    
    return this.mapBTCPayInvoice(response.data);
  }
  
  async confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    // BTCPay invoices are confirmed by payment - just retrieve status
    return this.getPaymentIntent(paymentIntentId);
  }
  
  async cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    await this.client.post("/invoices/" + paymentIntentId + "/cancel");
    return this.getPaymentIntent(paymentIntentId);
  }
  
  async getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent> {
    const response = await this.client.get<BTCPayInvoice>("/invoices/" + paymentIntentId);
    return this.mapBTCPayInvoice(response.data);
  }
  
  async handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent> {
    if (!this.webhookSecret) {
      throw new Error("BTCPay webhook secret not configured");
    }
    if (!this.verifyHmacSha256(payload, signature, this.webhookSecret, "hex")) {
      throw new Error("Invalid BTCPay webhook signature");
    }

    let data: unknown;
    try {
      data = typeof payload === "string" ? JSON.parse(payload) : payload;
    } catch {
      throw new Error("Invalid BTCPay webhook payload");
    }

    return {
      type: (data as { type?: string })?.type || "btcpay.event",
      data,
      provider: "btcpay",
      timestamp: new Date(),
    };
  }
  
  private mapBTCPayInvoice(invoice: BTCPayInvoice): PaymentIntent {
    return {
      id: invoice.id,
      amount: invoice.amount,
      currency: invoice.currency,
      provider: "btcpay",
      status: this.mapStatus(invoice.status.toLowerCase()),
      metadata: invoice.metadata,
      createdAt: new Date(invoice.createdTime),
      updatedAt: new Date(invoice.expirationTime),
    };
  }
}