import "dotenv/config";
import { createServer, IncomingMessage, ServerResponse } from "http";
import { readFile } from "fs/promises";
import { join } from "path";
import { parse } from "url";
import { timingSafeEqual } from "crypto";
import {
  handleCreatePaymentIntent,
  handleConfirmPaymentIntent,
  handleCancelPaymentIntent,
  handleGetPaymentIntent,
  handleWebhook,
  getAvailableProviders,
  getDefaultProvider,
  isDemoMode
} from "./handlers.js";
import { CreatePaymentIntentParams, PaymentProvider } from "../core/types.js";
import { formatEther, getAddress, isAddress, isHexString } from "ethers";
import { MINING_WEIGHTS, getMiningConfig, isAllowedMiningUser } from "../mining/config.js";
import { getMiningFeeConfig, isFreeMiningUser, referralCreditWei } from "../mining/fees.js";
import {
  checkClaimEligibility,
  getMiningProvider,
  getMiningStats,
  getReferralCredit,
  recordFeePaid,
  recordReferralCredit,
  verifyMiningPayment,
} from "../mining/payments.js";
import { reportHashFor, scoreOf, signVoucher, signVoucherV2, validateUnits } from "../mining/voucher.js";

const PORT = parseInt(process.env.PORT || "3000");
const API_KEY = process.env.API_KEY;

function getHeader(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value || "";
}

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", chunk => body += chunk);
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function parseJson(raw: string): any {
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res: ServerResponse, status: number, data: any) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function isAuthorized(req: IncomingMessage): boolean {
  if (!API_KEY) return true;
  const auth = getHeader(req, "authorization");
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const provided = bearer || getHeader(req, "x-api-key");
  if (!provided) return false;
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(API_KEY);
  return providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);
}

const voucherHits = new Map<string, number[]>();

function allowVoucher(ip: string): boolean {
  const now = Date.now();
  const recent = (voucherHits.get(ip) || []).filter(timestamp => now - timestamp < 60_000);
  if (recent.length >= 20) {
    voucherHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  voucherHits.set(ip, recent);
  return true;
}

function getWebhookSignature(req: IncomingMessage, provider: PaymentProvider): string {
  switch (provider) {
    case "stripe":
      return getHeader(req, "stripe-signature");
    case "orca":
      return getHeader(req, "x-webhook-signature") || getHeader(req, "orcarail-signature") || getHeader(req, "x-orca-signature");
    case "circle":
      return getHeader(req, "x-circle-signature") || getHeader(req, "circle-signature");
    case "btcpay":
      return getHeader(req, "btcpay-sig") || getHeader(req, "btcpay-signature");
    default:
      return getHeader(req, "x-webhook-signature");
  }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const { pathname, query } = parse(req.url || "", true);
  const method = req.method;

  try {
    // Serve web app
    if ((pathname === "/" || pathname === "/index.html") && method === "GET") {
      const html = await readFile(join(process.cwd(), "public", "index.html"), "utf-8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }

    const staticFiles: Record<string, { file: string; type: string }> = {
      "/mining": { file: "mining.html", type: "text/html; charset=utf-8" },
      "/mining.html": { file: "mining.html", type: "text/html; charset=utf-8" },
      "/mining.js": { file: "mining.js", type: "application/javascript; charset=utf-8" },
      "/deploy-payn-v2": { file: "deploy-payn-v2.html", type: "text/html; charset=utf-8" },
      "/deploy-payn-v2.html": { file: "deploy-payn-v2.html", type: "text/html; charset=utf-8" },
      "/PayeerNexusTokenV2.json": { file: "PayeerNexusTokenV2.json", type: "application/json; charset=utf-8" },
    };
    const staticFile = pathname ? staticFiles[pathname] : undefined;
    if (staticFile && method === "GET") {
      const content = await readFile(join(process.cwd(), "public", staticFile.file), "utf-8");
      res.writeHead(200, { "Content-Type": staticFile.type });
      return res.end(content);
    }

    // Mining configuration (public: the frontend needs the contract and chain)
    if (pathname === "/api/mining/config" && method === "GET") {
      const config = getMiningConfig();
      const chainId = Number(process.env.CHAIN_ID || 137);
      const feeConfig = getMiningFeeConfig();
      const user = typeof query.user === "string" ? query.user : "";
      const free = feeConfig ? Boolean(user && isAddress(user) && isFreeMiningUser(user)) : true;
      return sendJson(res, 200, {
        configured: Boolean(config),
        chainId: config?.chainId ?? (Number.isInteger(chainId) ? chainId : 137),
        contract: config?.contract ?? null,
        reportSigner: config?.reportSignerAddress ?? null,
        weights: MINING_WEIGHTS,
        rewardFactor: config?.rewardFactor ?? process.env.REWARD_FACTOR ?? "1000000000000000",
        voucherTtlSeconds: config?.voucherTtlSeconds ?? 600,
        version: config?.version ?? 1,
        split: config?.version === 2 ? { ownerBps: 500, referralBps: 500 } : null,
        owner: process.env.MINING_OWNER_ADDRESS || null,
        fee: feeConfig
          ? {
              enabled: true,
              amountPol: feeConfig.feePol,
              recipient: feeConfig.recipient,
              referralShareBps: feeConfig.referralShareBps,
              free,
            }
          : { enabled: false, free: true },
      });
    }

    if (pathname === "/api/mining/eligibility" && method === "GET") {
      const config = getMiningConfig();
      if (!config) {
        return sendJson(res, 503, { error: "La minería on-chain no está configurada" });
      }
      const user = typeof query.user === "string" ? query.user : "";
      const reportHash = typeof query.reportHash === "string" ? query.reportHash : "";
      if (!isAddress(user) || !isHexString(reportHash, 32)) {
        return sendJson(res, 400, { error: "Parámetros inválidos" });
      }
      const provider = getMiningProvider();
      const eligibility = await checkClaimEligibility(provider, config.contract, user, reportHash);
      return sendJson(res, eligibility.ok ? 200 : 409, eligibility);
    }

    // Signed mining voucher (public, rate limited)
    if (pathname === "/api/mining/voucher" && method === "POST") {
      const config = getMiningConfig();
      if (!config) {
        return sendJson(res, 503, { error: "La minería on-chain no está configurada" });
      }

      const ip = req.socket.remoteAddress || "unknown";
      if (!allowVoucher(ip)) {
        return sendJson(res, 429, { error: "Demasiadas solicitudes, intenta de nuevo en un minuto" });
      }

      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "JSON inválido" });
      }

      if (typeof body.user !== "string" || !isAddress(body.user)) {
        return sendJson(res, 400, { error: "Dirección de usuario inválida" });
      }

      if (!isAllowedMiningUser(body.user)) {
        return sendJson(res, 403, { error: "La minería está restringida a la wallet autorizada" });
      }

      const referrerRaw = typeof body.referrer === "string" ? body.referrer.trim() : "";
      if (referrerRaw && !isAddress(referrerRaw)) {
        return sendJson(res, 400, { error: "Dirección de referido inválida" });
      }
      const referrer =
        referrerRaw && referrerRaw.toLowerCase() !== body.user.toLowerCase() ? referrerRaw : "";

      const units = validateUnits(body.units ?? body);
      if (!units) {
        return sendJson(res, 400, { error: "Unidades inválidas" });
      }

      let reportHash = body.reportHash;
      if (!reportHash) {
        if (typeof body.peerId !== "string" || typeof body.nonce !== "string") {
          return sendJson(res, 400, { error: "Falta reportHash o peerId+nonce" });
        }
        reportHash = reportHashFor(body.peerId, body.nonce);
      }
      if (typeof reportHash !== "string" || !isHexString(reportHash, 32)) {
        return sendJson(res, 400, { error: "reportHash inválido" });
      }

      const feeConfig = getMiningFeeConfig();
      const free = feeConfig ? isFreeMiningUser(body.user) : true;
      let referralCreditPol: string | null = null;

      if (feeConfig && !free) {
        const paymentTxHash = body.paymentTxHash;
        if (typeof paymentTxHash !== "string" || !paymentTxHash) {
          return sendJson(res, 402, {
            error: `Se requiere el pago de la comisión de minería (${feeConfig.feePol} POL)`,
            fee: { amountPol: feeConfig.feePol, recipient: feeConfig.recipient },
          });
        }

        const provider = getMiningProvider();
        const eligibility = await checkClaimEligibility(provider, config.contract, body.user, reportHash);
        if (!eligibility.ok) {
          return sendJson(res, 409, { error: eligibility.error });
        }

        const payment = await verifyMiningPayment(provider, paymentTxHash, body.user, feeConfig);
        if (!payment.ok) {
          return sendJson(res, 402, {
            error: payment.error,
            fee: { amountPol: feeConfig.feePol, recipient: feeConfig.recipient },
          });
        }
        recordFeePaid(feeConfig.feeWei);

        if (referrer) {
          const credit = referralCreditWei(feeConfig.feeWei, feeConfig.referralShareBps);
          recordReferralCredit(referrer, credit);
          referralCreditPol = formatEther(credit);
        }
      }

      try {
        const voucher =
          config.version === 2
            ? signVoucherV2(config, {
                user: body.user,
                referrer: referrer || undefined,
                reportHash,
                units,
              })
            : signVoucher(config, { user: body.user, reportHash, units });
        return sendJson(res, 200, {
          ...voucher,
          version: config.version,
          score: scoreOf(units),
          fee: feeConfig
            ? {
                enabled: true,
                free,
                amountPol: feeConfig.feePol,
                recipient: feeConfig.recipient,
                referralShareBps: feeConfig.referralShareBps,
              }
            : { enabled: false, free: true },
          referralCreditPol,
        });
      } catch (error) {
        return sendJson(res, 400, {
          error: error instanceof Error ? error.message : "Voucher inválido",
        });
      }
    }

    if (pathname === "/api/mining/referrals" && method === "GET") {
      const address = typeof query.address === "string" ? query.address : "";
      if (!isAddress(address)) {
        return sendJson(res, 400, { error: "Dirección inválida" });
      }
      return sendJson(res, 200, {
        address: getAddress(address),
        pendingPol: formatEther(getReferralCredit(address)),
      });
    }

    if (pathname === "/api/mining/stats" && method === "GET") {
      const stats = getMiningStats();
      return sendJson(res, 200, {
        totalFeesPol: formatEther(stats.totalFeesWei),
        paidClaims: stats.paidClaims,
      });
    }

    // Health check
    if (pathname === "/health" && method === "GET") {
      return sendJson(res, 200, {
        status: "ok",
        demoMode: isDemoMode(),
        providers: getAvailableProviders(),
        defaultProvider: getDefaultProvider(),
      });
    }

    // Get available providers
    if (pathname === "/providers" && method === "GET") {
      return sendJson(res, 200, {
        providers: getAvailableProviders(),
        default: getDefaultProvider(),
      });
    }

    // Payment endpoints are protected when API_KEY is configured
    if (pathname?.startsWith("/payment-intents") && !isAuthorized(req)) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }

    // Create payment intent
    if (pathname === "/payment-intents" && method === "POST") {
      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON body" });
      }

      const params: CreatePaymentIntentParams = {
        amount: body.amount,
        currency: body.currency || "USD",
        provider: body.provider,
        metadata: body.metadata,
        returnUrl: body.returnUrl,
      };

      if (typeof params.amount !== "number" || !Number.isFinite(params.amount) || params.amount <= 0) {
        return sendJson(res, 400, { error: "Invalid amount" });
      }

      const intent = await handleCreatePaymentIntent(params);
      return sendJson(res, 201, intent);
    }

    // Get payment intent
    if (pathname?.startsWith("/payment-intents/") && method === "GET") {
      const paymentIntentId = pathname.split("/")[2];
      const provider = getHeader(req, "x-provider") as PaymentProvider | undefined;
      const intent = await handleGetPaymentIntent(paymentIntentId, provider);
      return sendJson(res, 200, intent);
    }

    // Confirm payment intent
    if (pathname?.match(/^\/payment-intents\/[^/]+\/confirm$/) && method === "POST") {
      const paymentIntentId = pathname.split("/")[2];
      const provider = getHeader(req, "x-provider") as PaymentProvider | undefined;
      const intent = await handleConfirmPaymentIntent(paymentIntentId, provider);
      return sendJson(res, 200, intent);
    }

    // Cancel payment intent
    if (pathname?.match(/^\/payment-intents\/[^/]+\/cancel$/) && method === "POST") {
      const paymentIntentId = pathname.split("/")[2];
      const provider = getHeader(req, "x-provider") as PaymentProvider | undefined;
      const intent = await handleCancelPaymentIntent(paymentIntentId, provider);
      return sendJson(res, 200, intent);
    }

    // Webhook endpoint (verified by provider signature, not API key)
    if (pathname?.startsWith("/webhook/") && method === "POST") {
      const provider = pathname.split("/")[2] as PaymentProvider;
      const signature = getWebhookSignature(req, provider);
      const keyId = provider === "circle" ? getHeader(req, "x-circle-key-id") : undefined;
      const raw = await readRawBody(req);

      const event = await handleWebhook(provider, raw, signature, keyId);
      return sendJson(res, 200, { received: true, event });
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    console.error("Request error:", error);
    sendJson(res, 500, { error: error instanceof Error ? error.message : "Internal error" });
  }
}

const server = createServer(handleRequest);

server.listen(PORT, () => {
  console.log("Payeer Payment Gateway running on http://localhost:" + PORT);
  console.log("Demo mode: " + isDemoMode());
  console.log("Available providers: " + getAvailableProviders().join(", "));
  console.log("Default provider: " + getDefaultProvider());
});

export { server };
