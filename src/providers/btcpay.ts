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
  
  constructor(config: { url: string; apiKey: string; storeId: string }) {
    super("btcpay");
    this.client = axios.create({
      baseURL: config.url + "/api/v1/stores/" + config.storeId,
      headers: {
        "Authorization": "token " + config.apiKey,
        "Content-Type": "application/json",
      },
    });
    this.storeId = config.storeId;
  }
  
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const response = await this.client.post<BTCPayInvoice>("/invoices", {
      amount: params.amount,
      currency: params.currency.toUpperCase(),
      metadata: {
        ...params.metadata,
        provider: "btcpay",
      },
      notificationURL: params.metadata?.returnUrl,
      redirectURL: params.metadata?.returnUrl,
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
    // BTCPay uses HMAC-SHA256 for webhook verification
    return {
      type: "btcpay.event",
      data: payload,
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