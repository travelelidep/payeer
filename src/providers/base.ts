import { createHmac, timingSafeEqual } from "crypto";
import { ProviderAdapter, PaymentIntent, CreatePaymentIntentParams, PaymentProvider, WebhookEvent, PaymentStatus } from "../core/types.js";

export abstract class BaseProviderAdapter implements ProviderAdapter {
  protected provider: PaymentProvider;
  
  constructor(provider: PaymentProvider) {
    this.provider = provider;
  }
  
  abstract createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent>;
  abstract confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  abstract cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  abstract handleWebhook(payload: unknown, signature: string, keyId?: string): Promise<WebhookEvent>;
  abstract getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  
  protected generateId(prefix: string): string {
    return prefix + "_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
  }
  
  protected rawBody(payload: unknown): string {
    if (typeof payload === "string") return payload;
    if (Buffer.isBuffer(payload)) return payload.toString("utf8");
    return JSON.stringify(payload);
  }

  protected verifyHmacSha256(
    payload: unknown,
    signature: string,
    secret: string,
    encoding: "hex" | "base64" = "hex"
  ): boolean {
    if (!signature) return false;
    const expected = createHmac("sha256", secret)
      .update(this.rawBody(payload))
      .digest(encoding);
    const provided = signature.startsWith("sha256=") ? signature.slice(7) : signature;
    const normalize = (value: string) => encoding === "hex" ? value.toLowerCase() : value;
    const expectedBuf = Buffer.from(normalize(expected));
    const providedBuf = Buffer.from(normalize(provided));
    return expectedBuf.length === providedBuf.length && timingSafeEqual(expectedBuf, providedBuf);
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