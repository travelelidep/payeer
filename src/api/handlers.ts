import { createGateway, getGateway } from '../index.js';
import { CreatePaymentIntentParams, PaymentProvider } from '../core/types.js';

const gateway = createGateway();

export async function handleCreatePaymentIntent(params: CreatePaymentIntentParams) {
  return gateway.createPaymentIntent(params);
}

export async function handleConfirmPaymentIntent(paymentIntentId: string, provider?: PaymentProvider) {
  return gateway.confirmPaymentIntent(paymentIntentId, provider);
}

export async function handleCancelPaymentIntent(paymentIntentId: string, provider?: PaymentProvider) {
  return gateway.cancelPaymentIntent(paymentIntentId, provider);
}

export async function handleGetPaymentIntent(paymentIntentId: string, provider?: PaymentProvider) {
  return gateway.getPaymentIntent(paymentIntentId, provider);
}

export async function handleWebhook(provider: PaymentProvider, payload: unknown, signature: string, keyId?: string) {
  return gateway.handleWebhook(provider, payload, signature, keyId);
}

export function getAvailableProviders() {
  return gateway.getAvailableProviders();
}

export function getDefaultProvider() {
  return gateway.getDefaultProvider();
}

export function isDemoMode() {
  return gateway.isDemoMode();
}
