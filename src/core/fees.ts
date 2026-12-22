export interface FeeLine {
  id: string;
  label: string;
  bps: number;
  percent: number;
  description: string;
  fundedFrom?: string;
}

/**
 * Single source of truth for every platform fee shown in the UI or the API.
 * Provider costs are pass-through and live in PROVIDER_COSTS, never here.
 */
export const FEE_SCHEDULE = {
  gateway: {
    id: "gateway",
    label: "Pagos (gateway)",
    bps: 200,
    percent: 2,
    description: "Comisión de la pasarela por pago procesado. El comercio recibe el 98%.",
  },
  swap: {
    id: "swap",
    label: "Intercambio",
    bps: 150,
    percent: 1.5,
    description: "Comisión por conversión instantánea entre monedas.",
  },
  cashback: {
    id: "cashback",
    label: "Cashback al pagador",
    bps: 50,
    percent: 0.5,
    description: "Se paga con la comisión de pagos; no es un cargo extra.",
    fundedFrom: "gateway",
  },
} as const;

export type FeeId = keyof typeof FEE_SCHEDULE;

export const REFERRAL_POLICY = {
  levels: 1,
  shareBps: 500,
  sharePercent: 5,
  maxShareBps: 500,
  description:
    "Un solo nivel: el referidor directo recibe el 5% del cobro. Sin segundo nivel ni comisiones apiladas.",
} as const;

export const PROVIDER_COSTS = [
  { id: "stripe", label: "Stripe", note: "1.5% + fee fijo. Es coste del proveedor, no de la pasarela." },
  { id: "orca", label: "OrcaRail", note: "0.5% (primeros 100 pagos sin comisión). Coste del proveedor." },
  { id: "circle", label: "Circle (USDC)", note: "Coste según Circle. Se suma aparte." },
  { id: "btcpay", label: "BTCPay Server", note: "0% de proveedor; tú pagas el nodo y el gas." },
] as const;

export function platformFees(): FeeLine[] {
  return Object.values(FEE_SCHEDULE).map((fee) => ({ ...fee }) as FeeLine);
}

export function feePercent(id: FeeId): number {
  return FEE_SCHEDULE[id].percent;
}

export function feeBps(id: FeeId): number {
  return FEE_SCHEDULE[id].bps;
}

export function feeTable() {
  return {
    currency: "USD",
    platform: platformFees(),
    referral: REFERRAL_POLICY,
    providerCosts: PROVIDER_COSTS,
    updatedAt: new Date().toISOString(),
  };
}
