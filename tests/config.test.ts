import { describe, it, expect, afterEach, vi } from 'vitest';
import { createGateway } from '../src/index.js';

describe('Demo mode configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails closed when demo mode is off and no provider is configured', () => {
    vi.stubEnv('DEMO_MODE', 'false');
    vi.stubEnv('DEFAULT_PROVIDER', 'mock');
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('ORCA_API_KEY', '');
    vi.stubEnv('CIRCLE_API_KEY', '');
    vi.stubEnv('BTCPAY_URL', '');

    expect(() => createGateway()).toThrow(/No payment providers configured/);
  });

  it('registers the mock provider in demo mode', () => {
    vi.stubEnv('DEMO_MODE', 'true');

    const gateway = createGateway();

    expect(gateway.isDemoMode()).toBe(true);
    expect(gateway.getAvailableProviders()).toContain('mock');
  });

  it('never registers the mock provider outside demo mode', () => {
    vi.stubEnv('DEMO_MODE', 'false');
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fake');

    const gateway = createGateway();

    expect(gateway.isDemoMode()).toBe(false);
    expect(gateway.getAvailableProviders()).toContain('stripe');
    expect(gateway.getAvailableProviders()).not.toContain('mock');
  });
});
