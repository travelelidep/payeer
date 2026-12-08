export type PaymentProvider = 'stripe' | 'orca' | 'circle' | 'btcpay' | 'mock';

export interface PaymentIntent {
  id: string;
  amount: number;
  currency: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  metadata?: Record<string, string>;
  clientSecret?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentStatus = 
  | 'pending'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'canceled'
  | 'requires_action';

export interface CreatePaymentIntentParams {
  amount: number;
  currency: string;
  provider: PaymentProvider;
  metadata?: Record<string, string>;
  returnUrl?: string;
}

export interface PaymentProviderConfig {
  stripe?: {
    secretKey: string;
    publishableKey: string;
    webhookSecret?: string;
  };
  orca?: {
    apiKey: string;
    webhookSecret?: string;
    baseUrl?: string;
  };
  circle?: {
    apiKey: string;
    entitySecret?: string;
    webhookSecret?: string;
    baseUrl?: string;
  };
  btcpay?: {
    url: string;
    apiKey: string;
    storeId: string;
    webhookSecret?: string;
  };
  mock?: {
    delay?: number;
    shouldSucceed?: boolean;
  };
}

export interface ProviderAdapter {
  createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent>;
  confirmPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  cancelPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
  handleWebhook(payload: unknown, signature: string): Promise<WebhookEvent>;
  getPaymentIntent(paymentIntentId: string): Promise<PaymentIntent>;
}

export interface WebhookEvent {
  type: string;
  data: unknown;
  provider: PaymentProvider;
  timestamp: Date;
}

export interface PaymentGatewayConfig {
  defaultProvider: PaymentProvider;
  providers: PaymentProviderConfig;
  demoMode: boolean;
}
