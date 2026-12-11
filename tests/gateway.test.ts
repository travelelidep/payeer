import { describe, it, expect } from 'vitest';
import { createGateway } from '../src/index.js';
import {
  PaymentIntent,
  CreatePaymentIntentParams,
  PaymentProvider,
  ProviderAdapter,
  WebhookEvent,
} from '../src/core/types.js';

class FakeProvider implements ProviderAdapter {
  private intents = new Map<string, PaymentIntent>();
  private counter = 0;

  constructor(private shouldSucceed = true) {}

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    const now = new Date();
    const id = `pi_test_${++this.counter}`;
    const intent: PaymentIntent = {
      id,
      amount: params.amount,
      currency: params.currency,
      provider: 'stripe',
      status: 'pending',
      clientSecret: `${id}_secret`,
      createdAt: now,
      updatedAt: now,
    };
    this.intents.set(id, intent);
    return intent;
  }

  async confirmPaymentIntent(id: string): Promise<PaymentIntent> {
    return this.update(id, this.shouldSucceed ? 'succeeded' : 'failed');
  }

  async cancelPaymentIntent(id: string): Promise<PaymentIntent> {
    return this.update(id, 'canceled');
  }

  async getPaymentIntent(id: string): Promise<PaymentIntent> {
    const intent = this.intents.get(id);
    if (!intent) throw new Error('Payment intent not found');
    return intent;
  }

  async handleWebhook(): Promise<WebhookEvent> {
    throw new Error('not used');
  }

  private update(id: string, status: PaymentIntent['status']): PaymentIntent {
    const intent = this.intents.get(id);
    if (!intent) throw new Error('Payment intent not found');
    const updated = { ...intent, status, updatedAt: new Date() };
    this.intents.set(id, updated);
    return updated;
  }
}

function makeGateway(shouldSucceed = true) {
  const gateway = createGateway({
    defaultProvider: 'stripe',
    providers: { stripe: { secretKey: 'sk_test_fake', publishableKey: '' } },
  });
  (
    gateway as unknown as { providers: Map<PaymentProvider, ProviderAdapter> }
  ).providers.set('stripe', new FakeProvider(shouldSucceed));
  return gateway;
}

describe('Payeer Payment Gateway', () => {
  it('creates a payment intent', async () => {
    const gateway = makeGateway();

    const intent = await gateway.createPaymentIntent({
      amount: 10.0,
      currency: 'USD',
      provider: 'stripe',
    });

    expect(intent.id).toMatch(/^pi_test_/);
    expect(intent.amount).toBe(10.0);
    expect(intent.currency).toBe('USD');
    expect(intent.provider).toBe('stripe');
    expect(intent.status).toBe('pending');
    expect(intent.clientSecret).toMatch(/_secret$/);
  });

  it('confirms a payment intent', async () => {
    const gateway = makeGateway();

    const intent = await gateway.createPaymentIntent({
      amount: 25.5,
      currency: 'EUR',
      provider: 'stripe',
    });

    const confirmed = await gateway.confirmPaymentIntent(intent.id);

    expect(confirmed.id).toBe(intent.id);
    expect(confirmed.status).toBe('succeeded');
  });

  it('cancels a payment intent', async () => {
    const gateway = makeGateway();

    const intent = await gateway.createPaymentIntent({
      amount: 5.0,
      currency: 'USD',
      provider: 'stripe',
    });

    const canceled = await gateway.cancelPaymentIntent(intent.id);

    expect(canceled.id).toBe(intent.id);
    expect(canceled.status).toBe('canceled');
  });

  it('gets a payment intent', async () => {
    const gateway = makeGateway();

    const intent = await gateway.createPaymentIntent({
      amount: 100.0,
      currency: 'GBP',
      provider: 'stripe',
    });

    const retrieved = await gateway.getPaymentIntent(intent.id);

    expect(retrieved.id).toBe(intent.id);
    expect(retrieved.amount).toBe(100.0);
    expect(retrieved.currency).toBe('GBP');
  });

  it('returns the configured providers', () => {
    const gateway = makeGateway();
    expect(gateway.getAvailableProviders()).toEqual(['stripe']);
  });

  it('marks a failed confirmation', async () => {
    const gateway = makeGateway(false);

    const intent = await gateway.createPaymentIntent({
      amount: 10.0,
      currency: 'USD',
      provider: 'stripe',
    });

    const confirmed = await gateway.confirmPaymentIntent(intent.id);

    expect(confirmed.status).toBe('failed');
  });
});
