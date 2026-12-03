import { describe, it, expect, beforeEach } from 'vitest';
import { createGateway } from '../src/index.js';
import { MockProvider } from '../src/providers/mock.js';
import { PaymentGatewayConfig } from '../src/core/types.js';

describe('Payeer Payment Gateway', () => {
  let config: PaymentGatewayConfig;
  
  beforeEach(() => {
    config = {
      demoMode: true,
      defaultProvider: 'mock',
      providers: {
        mock: {
          delay: 10,
          shouldSucceed: true,
        },
      },
    };
  });
  
  it('should create payment intent with mock provider', async () => {
    const gateway = createGateway(config);
    
    const intent = await gateway.createPaymentIntent({
      amount: 10.00,
      currency: 'USD',
      provider: 'mock',
    });
    
    expect(intent.id).toMatch(/^pi_mock_/);
    expect(intent.amount).toBe(10.00);
    expect(intent.currency).toBe('USD');
    expect(intent.provider).toBe('mock');
    expect(intent.status).toBe('pending');
    expect(intent.clientSecret).toMatch(/^mock_secret_/);
  });
  
  it('should confirm payment intent', async () => {
    const gateway = createGateway(config);
    
    const intent = await gateway.createPaymentIntent({
      amount: 25.50,
      currency: 'EUR',
      provider: 'mock',
    });
    
    const confirmed = await gateway.confirmPaymentIntent(intent.id);
    
    expect(confirmed.id).toBe(intent.id);
    expect(confirmed.status).toBe('succeeded');
  });
  
  it('should cancel payment intent', async () => {
    const gateway = createGateway(config);
    
    const intent = await gateway.createPaymentIntent({
      amount: 5.00,
      currency: 'USD',
      provider: 'mock',
    });
    
    const canceled = await gateway.cancelPaymentIntent(intent.id);
    
    expect(canceled.id).toBe(intent.id);
    expect(canceled.status).toBe('canceled');
  });
  
  it('should get payment intent', async () => {
    const gateway = createGateway(config);
    
    const intent = await gateway.createPaymentIntent({
      amount: 100.00,
      currency: 'GBP',
      provider: 'mock',
    });
    
    const retrieved = await gateway.getPaymentIntent(intent.id);
    
    expect(retrieved.id).toBe(intent.id);
    expect(retrieved.amount).toBe(100.00);
    expect(retrieved.currency).toBe('GBP');
  });
  
  it('should return available providers', async () => {
    const gateway = createGateway(config);
    const providers = gateway.getAvailableProviders();
    
    expect(providers).toContain('mock');
  });
  
  it('should handle mock provider failure', async () => {
    const failConfig: PaymentGatewayConfig = {
      ...config,
      providers: {
        mock: {
          delay: 10,
          shouldSucceed: false,
        },
      },
    };
    
    const gateway = createGateway(failConfig);
    
    const intent = await gateway.createPaymentIntent({
      amount: 10.00,
      currency: 'USD',
      provider: 'mock',
    });
    
    const confirmed = await gateway.confirmPaymentIntent(intent.id);
    
    expect(confirmed.status).toBe('failed');
  });
});
