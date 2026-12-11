import { describe, it, expect, afterEach, vi } from 'vitest';
import { createGateway } from '../src/index.js';

describe('Payment provider configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('starts without providers and fails closed', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('ORCA_API_KEY', '');
    vi.stubEnv('CIRCLE_API_KEY', '');
    vi.stubEnv('BTCPAY_URL', '');
    vi.stubEnv('DEFAULT_PROVIDER', '');

    const gateway = createGateway();

    expect(gateway.getAvailableProviders()).toEqual([]);
    expect(gateway.getDefaultProvider()).toBeNull();
    await expect(
      gateway.createPaymentIntent({ amount: 10, currency: 'USD', provider: 'stripe' })
    ).rejects.toThrow(/No payment provider configured/);
  });

  it('registers only a real provider when credentials exist', () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fake');
    vi.stubEnv('DEFAULT_PROVIDER', 'stripe');

    const gateway = createGateway();

    expect(gateway.getAvailableProviders()).toEqual(['stripe']);
    expect(gateway.getDefaultProvider()).toBe('stripe');
    expect(gateway.getAvailableProviders()).not.toContain('mock');
  });

  it('ignores DEMO_MODE and never registers the mock provider', () => {
    vi.stubEnv('DEMO_MODE', 'true');
    vi.stubEnv('STRIPE_SECRET_KEY', '');

    const gateway = createGateway();

    expect(gateway.getAvailableProviders()).not.toContain('mock');
  });
});
