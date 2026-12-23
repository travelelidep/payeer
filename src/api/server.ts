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
  getDefaultProvider
} from "./handlers.js";
import { CreatePaymentIntentParams, PaymentProvider } from "../core/types.js";
import { formatEther, getAddress, isAddress, isHexString } from "ethers";
import {
  MINING_WEIGHTS,
  getMiningConfig,
  getMiningPublicConfig,
  isAllowedMiningUser,
} from "../mining/config.js";
import { getMiningFeeConfig, isFreeMiningUser, referralCreditWei } from "../mining/fees.js";
import { REFERRAL_POLICY, feeTable } from "../core/fees.js";
import { audit, getAuditMerged } from "../core/audit.js";
import { IdempotencyStore } from "../core/idempotency.js";
import { RateLimiter } from "../core/ratelimit.js";
import {
  consumeVerifiedUnits,
  emptyUnits,
  getUnitsMode,
  getReportSecret,
  hasUnits,
  loadVerifiedUnits,
  recordVerifiedUnits,
  verifyReport,
} from "../mining/rewards.js";
import {
  checkClaimEligibility,
  getClaimCap,
  getMiningProvider,
  getMiningStats,
  getReferralCredit,
  isReportClaimed,
  recordFeePaid,
  recordReferralCredit,
  verifyMiningPayment,
} from "../mining/payments.js";
import { capUnitsForScore, reportHashFor, scoreOf, signVoucher, signVoucherV2, validateUnits } from "../mining/voucher.js";
import { createWorkSession, solveWorkSession } from "../mining/work.js";
import { clearPendingVoucher, loadPendingVoucher, savePendingVoucher } from "../mining/pending.js";

const PORT = parseInt(process.env.PORT || "3000");
const API_KEY = process.env.API_KEY;

function getHeader(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value || "";
}

function requestOrigin(req: IncomingMessage): string {
  const host = (getHeader(req, "x-forwarded-host") || getHeader(req, "host")).split(",")[0].trim();
  if (!host) return "";
  const proto = (getHeader(req, "x-forwarded-proto") || "https").split(",")[0].trim() || "https";
  return `${proto}://${host}`;
}

function applySecurityHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  if (requestOrigin(req).startsWith("https://")) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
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

function isAdminAuthorized(req: IncomingMessage): boolean {
  return !!API_KEY && isAuthorized(req);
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

function getClientIp(req: IncomingMessage): string {
  const forwarded = getHeader(req, "x-forwarded-for");
  return forwarded.split(",")[0].trim() || req.socket.remoteAddress || "unknown";
}

const workHits = new Map<string, number[]>();

function allowWorkStart(ip: string): boolean {
  const now = Date.now();
  const recent = (workHits.get(ip) || []).filter(timestamp => now - timestamp < 60_000);
  if (recent.length >= 60) {
    workHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  workHits.set(ip, recent);
  return true;
}

const paymentLimiter = new RateLimiter(30, 60_000);
const idempotency = new IdempotencyStore(24 * 60 * 60 * 1000);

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

  applySecurityHeaders(req, res);

  try {
    // Serve web app
    if ((pathname === "/" || pathname === "/index.html") && method === "GET") {
      const html = await readFile(join(process.cwd(), "public", "index.html"), "utf-8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, must-revalidate" });
      return res.end(html);
    }

    const staticFiles: Record<string, { file: string; type: string }> = {
      "/mining": { file: "mining.html", type: "text/html; charset=utf-8" },
      "/mining.html": { file: "mining.html", type: "text/html; charset=utf-8" },
      "/mining.js": { file: "mining.js", type: "application/javascript; charset=utf-8" },
      "/liquidity": { file: "liquidity.html", type: "text/html; charset=utf-8" },
      "/liquidity.html": { file: "liquidity.html", type: "text/html; charset=utf-8" },
      "/liquidity.js": { file: "liquidity.js", type: "application/javascript; charset=utf-8" },
      "/lock": { file: "lock.html", type: "text/html; charset=utf-8" },
      "/lock.html": { file: "lock.html", type: "text/html; charset=utf-8" },
      "/lock.js": { file: "lock.js", type: "application/javascript; charset=utf-8" },
      "/liquidity-lock.json": { file: "liquidity-lock.json", type: "application/json; charset=utf-8" },
      "/wallet.js": { file: "wallet.js", type: "application/javascript; charset=utf-8" },
      "/guide.js": { file: "guide.js", type: "application/javascript; charset=utf-8" },
      "/vendor/ethers.umd.min.js": { file: "vendor/ethers.umd.min.js", type: "application/javascript; charset=utf-8" },
      "/admin": { file: "admin.html", type: "text/html; charset=utf-8" },
      "/signer": { file: "signer.html", type: "text/html; charset=utf-8" },
      "/verify": { file: "verify.html", type: "text/html; charset=utf-8" },
      "/verify.html": { file: "verify.html", type: "text/html; charset=utf-8" },
      "/terms": { file: "terms.html", type: "text/html; charset=utf-8" },
      "/terms.html": { file: "terms.html", type: "text/html; charset=utf-8" },
      "/privacy": { file: "privacy.html", type: "text/html; charset=utf-8" },
      "/privacy.html": { file: "privacy.html", type: "text/html; charset=utf-8" },
      "/contact": { file: "contact.html", type: "text/html; charset=utf-8" },
      "/contact.html": { file: "contact.html", type: "text/html; charset=utf-8" },
      "/robots.txt": { file: "robots.txt", type: "text/plain; charset=utf-8" },
      "/sitemap.xml": { file: "sitemap.xml", type: "application/xml; charset=utf-8" },
      "/verification/README.md": { file: "verification/README.md", type: "text/markdown; charset=utf-8" },
      "/verification/PayeerNexusTokenV2.json": { file: "verification/PayeerNexusTokenV2.json", type: "application/json; charset=utf-8" },
      "/verification/constructor-args.txt": { file: "verification/constructor-args.txt", type: "text/plain; charset=utf-8" },
      "/verification/metadata-hash.txt": { file: "verification/metadata-hash.txt", type: "text/plain; charset=utf-8" },
      "/verification/bytecode-diff.txt": { file: "verification/bytecode-diff.txt", type: "text/plain; charset=utf-8" },
      "/verification/support-ticket.md": { file: "verification/support-ticket.md", type: "text/markdown; charset=utf-8" },
      "/verification/support-email.eml": { file: "verification/support-email.eml", type: "message/rfc822" },
    };
    const staticFile = pathname ? staticFiles[pathname] : undefined;
    if (staticFile && method === "GET") {
      const content = await readFile(join(process.cwd(), "public", staticFile.file), "utf-8");
      const revalidate = /html|javascript/.test(staticFile.type);
      res.writeHead(200, {
        "Content-Type": staticFile.type,
        ...(revalidate ? { "Cache-Control": "no-cache, must-revalidate" } : {}),
      });
      return res.end(content);
    }

    if (pathname === "/verification/payeer-verification-package.zip" && method === "GET") {
      const zip = await readFile(join(process.cwd(), "public", "verification", "payeer-verification-package.zip"));
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="payeer-verification-package.zip"',
        "Cache-Control": "public, max-age=300",
      });
      return res.end(zip);
    }

    if (pathname === "/payn-logo.png" && method === "GET") {
      const image = await readFile(join(process.cwd(), "public", "payn-logo.png"));
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      });
      return res.end(image);
    }

    if (pathname === "/tokenlist.json" && method === "GET") {
      const raw = await readFile(join(process.cwd(), "public", "tokenlist.json"), "utf-8");
      const origin = requestOrigin(req);
      let body = raw;
      if (origin) {
        const list = JSON.parse(raw);
        list.logoURI = `${origin}/payn-logo.png`;
        for (const token of list.tokens ?? []) token.logoURI = `${origin}/payn-logo.png`;
        body = JSON.stringify(list, null, 2);
      }
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      });
      return res.end(body);
    }

    // Single fee table (public)
    if (pathname === "/api/fees" && method === "GET") {
      return sendJson(res, 200, feeTable());
    }

    // Mining configuration (public: the frontend needs the contract and chain)
    if (pathname === "/api/mining/config" && method === "GET") {
      const config = getMiningConfig();
      const publicConfig = getMiningPublicConfig();
      const chainId = Number(process.env.CHAIN_ID || 137);
      const feeConfig = getMiningFeeConfig();
      const user = typeof query.user === "string" ? query.user : "";
      const free = feeConfig ? Boolean(user && isAddress(user) && isFreeMiningUser(user)) : true;
      const version = config?.version ?? publicConfig?.version ?? 1;
      return sendJson(res, 200, {
        configured: Boolean(config),
        canSign: Boolean(config),
        chainId: config?.chainId ?? publicConfig?.chainId ?? (Number.isInteger(chainId) ? chainId : 137),
        contract: config?.contract ?? publicConfig?.contract ?? null,
        reportSigner: config?.reportSignerAddress ?? null,
        weights: MINING_WEIGHTS,
        rewardFactor:
          config?.rewardFactor ?? publicConfig?.rewardFactor ?? process.env.REWARD_FACTOR ?? "1000000000000000",
        voucherTtlSeconds: config?.voucherTtlSeconds ?? 600,
        version,
        split: version === 2 ? { ownerBps: 500, referralBps: 500 } : null,
        unitsMode: getUnitsMode(),
        referral: {
          levels: REFERRAL_POLICY.levels,
          maxShareBps: REFERRAL_POLICY.maxShareBps,
          shareBps: feeConfig?.referralShareBps ?? 0,
        },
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

    // Verified mining units (server-side ledger)
    if (pathname === "/api/mining/units" && method === "GET") {
      const user = typeof query.user === "string" ? query.user : "";
      if (!isAddress(user)) {
        return sendJson(res, 400, { error: "Dirección inválida" });
      }
      const units = (await loadVerifiedUnits(user)) ?? emptyUnits();
      return sendJson(res, 200, {
        user: getAddress(user),
        units,
        score: scoreOf(units),
        mode: getUnitsMode(),
      });
    }

    if (pathname === "/api/mining/units" && method === "POST") {
      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "JSON inválido" });
      }

      const user = typeof body.user === "string" ? body.user : "";
      if (!isAddress(user)) {
        return sendJson(res, 400, { error: "Dirección inválida" });
      }

      const units = validateUnits(body.units ?? body);
      if (!units) {
        return sendJson(res, 400, { error: "Unidades inválidas" });
      }

      const authorized = isAdminAuthorized(req);
      const nonce = typeof body.nonce === "string" ? body.nonce : "";
      const signature = typeof body.signature === "string" ? body.signature : "";
      const relaySecret = getReportSecret();
      if (!authorized && !(relaySecret && nonce && signature && verifyReport(user, nonce, units, signature))) {
        if (!API_KEY && !relaySecret) {
          return sendJson(res, 503, {
            error: "La minería requiere API_KEY o MINING_REPORT_SECRET para registrar unidades.",
          });
        }
        return sendJson(res, 401, { error: "No autorizado" });
      }

      const total = recordVerifiedUnits(user, units);
      audit({
        actor: authorized ? "api-key" : "relay",
        action: "mining.units",
        outcome: "ok",
        details: { user: getAddress(user) },
      });
      return sendJson(res, 200, { user: getAddress(user), units: total, score: scoreOf(total) });
    }

    if (pathname === "/api/mining/start" && method === "POST") {
      if (!allowWorkStart(getClientIp(req))) {
        return sendJson(res, 429, { error: "Demasiadas solicitudes, intenta de nuevo en un minuto" });
      }
      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "JSON inválido" });
      }
      const user = typeof body.user === "string" ? body.user : "";
      if (!isAddress(user)) {
        return sendJson(res, 400, { error: "Dirección inválida" });
      }
      const challenge = createWorkSession(user);
      if ("error" in challenge) {
        return sendJson(res, 403, { error: challenge.error });
      }
      return sendJson(res, 200, challenge);
    }

    if (pathname === "/api/mining/solve" && method === "POST") {
      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "JSON inválido" });
      }
      const user = typeof body.user === "string" ? body.user : "";
      const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
      const nonce = typeof body.nonce === "string" ? body.nonce : "";
      if (!isAddress(user) || !sessionId || !nonce) {
        return sendJson(res, 400, { error: "Parámetros inválidos" });
      }
      const result = solveWorkSession(sessionId, user, nonce);
      if (!result.ok) {
        return sendJson(res, result.status, { error: result.error });
      }
      audit({
        actor: "pow",
        action: "mining.work",
        outcome: "ok",
        details: { user: getAddress(user), gained: result.gained },
      });
      return sendJson(res, 200, {
        user: getAddress(user),
        units: result.units,
        score: result.score,
        gained: result.gained,
        hash: result.hash,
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

      const miningProvider = getMiningProvider();
      const pending = await loadPendingVoucher(body.user);
      if (pending) {
        const claimed = await isReportClaimed(miningProvider, config.contract, pending.reportHash);
        if (claimed === null) {
          return sendJson(res, 503, { error: "No se pudo verificar el vale pendiente" });
        }
        if (claimed) {
          await clearPendingVoucher(body.user);
        } else if (Date.now() < pending.deadline * 1000) {
          try {
            const voucher =
              config.version === 2
                ? signVoucherV2(config, {
                    user: body.user,
                    referrer: referrer || undefined,
                    reportHash: pending.reportHash,
                    units: pending.units,
                  })
                : signVoucher(config, {
                    user: body.user,
                    reportHash: pending.reportHash,
                    units: pending.units,
                  });
            await savePendingVoucher({
              user: body.user,
              reportHash: pending.reportHash,
              units: pending.units,
              deadline: voucher.deadline,
              issuedAt: Date.now(),
            });
            return sendJson(res, 200, {
              ...voucher,
              version: config.version,
              score: scoreOf(pending.units),
              fee: { enabled: false, free: true },
              referralCreditPol: null,
              pending: true,
            });
          } catch (error) {
            return sendJson(res, 400, {
              error: error instanceof Error ? error.message : "Voucher inválido",
            });
          }
        } else {
          recordVerifiedUnits(body.user, pending.units);
          await clearPendingVoucher(body.user);
        }
      }

      const units = await loadVerifiedUnits(body.user);
      if (!units || !hasUnits(units)) {
        return sendJson(res, 403, {
          error: "La wallet no tiene unidades verificadas por el servidor",
        });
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

      const claimCap = await getClaimCap(miningProvider, config.contract);
      if (!claimCap) {
        return sendJson(res, 503, { error: "No se pudo leer el tope de cobro del contrato" });
      }
      const claimUnits = capUnitsForScore(units, claimCap.maxScore, config.weights);
      if (!hasUnits(claimUnits)) {
        return sendJson(res, 409, { error: "Las unidades no alcanzan el mínimo de cobro" });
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
                units: claimUnits,
              })
            : signVoucher(config, { user: body.user, reportHash, units: claimUnits });
        await savePendingVoucher({
          user: body.user,
          reportHash,
          units: claimUnits,
          deadline: voucher.deadline,
          issuedAt: Date.now(),
        });
        consumeVerifiedUnits(body.user, claimUnits);
        return sendJson(res, 200, {
          ...voucher,
          version: config.version,
          score: scoreOf(claimUnits),
          capped: scoreOf(claimUnits) < scoreOf(units),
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

    if (pathname === "/api/mining/voucher/cancel" && method === "POST") {
      const config = getMiningConfig();
      if (!config) {
        return sendJson(res, 503, { error: "La minería on-chain no está configurada" });
      }
      const raw = await readRawBody(req);
      let body: any;
      try {
        body = parseJson(raw);
      } catch {
        return sendJson(res, 400, { error: "JSON inválido" });
      }
      const user = typeof body.user === "string" ? body.user : "";
      const reportHash = typeof body.reportHash === "string" ? body.reportHash : "";
      if (!isAddress(user) || !isHexString(reportHash, 32)) {
        return sendJson(res, 400, { error: "Parámetros inválidos" });
      }
      const pending = await loadPendingVoucher(user);
      if (!pending || pending.reportHash.toLowerCase() !== reportHash.toLowerCase()) {
        return sendJson(res, 200, { restored: false, claimed: false });
      }
      const claimed = await isReportClaimed(getMiningProvider(), config.contract, reportHash);
      if (claimed === null) {
        return sendJson(res, 503, {
          error: "No se pudo verificar el cobro; no se restauraron unidades",
        });
      }
      if (claimed) {
        await clearPendingVoucher(user);
        return sendJson(res, 200, { restored: false, claimed: true });
      }
      recordVerifiedUnits(user, pending.units);
      await clearPendingVoucher(user);
      const units = (await loadVerifiedUnits(user)) ?? emptyUnits();
      return sendJson(res, 200, {
        restored: true,
        claimed: false,
        units,
        score: scoreOf(units),
      });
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

    // Audit log (requires API_KEY)
    if (pathname === "/api/audit" && method === "GET") {
      if (!isAdminAuthorized(req)) {
        return sendJson(res, API_KEY ? 401 : 503, {
          error: API_KEY ? "Unauthorized" : "Audit log requires API_KEY",
        });
      }
      const limit = Math.min(Number(query.limit) || 100, 500);
      return sendJson(res, 200, { entries: await getAuditMerged(limit) });
    }

    // Health check
    if (pathname === "/health" && method === "GET") {
      return sendJson(res, 200, {
        status: "ok",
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

    // Create payment intent (rate limited + idempotent)
    if (pathname === "/payment-intents" && method === "POST") {
      const ip = getClientIp(req);
      if (!paymentLimiter.allow(ip)) {
        audit({ actor: ip, action: "payment.create", outcome: "denied", details: { reason: "rate_limit" } });
        return sendJson(res, 429, { error: "Too many requests" });
      }

      if (getAvailableProviders().length === 0) {
        return sendJson(res, 503, {
          error:
            "No hay proveedor de pagos configurado. Configura Stripe, OrcaRail, Circle o BTCPay en las variables de entorno.",
        });
      }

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

      const key = getHeader(req, "idempotency-key");
      const fingerprint = idempotency.fingerprint(params);
      if (key) {
        const lookup = idempotency.get<unknown>(key, fingerprint);
        if (lookup.status === "replayed") {
          return sendJson(res, 200, lookup.value);
        }
        if (lookup.status === "conflict") {
          audit({
            actor: ip,
            action: "payment.create",
            outcome: "denied",
            details: { reason: "idempotency_conflict" },
          });
          return sendJson(res, 409, {
            error: "Idempotency-Key reused with a different request",
          });
        }
      }

      const intent = await handleCreatePaymentIntent(params);
      if (key) idempotency.set(key, fingerprint, intent);
      audit({
        actor: ip,
        action: "payment.create",
        outcome: "ok",
        details: { id: intent.id, provider: intent.provider },
      });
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
      audit({ actor: provider, action: "webhook.receive", outcome: "ok" });
      return sendJson(res, 200, { received: true, event });
    }

    // SPA fallback: serve index.html for client-side routes.
    if (
      method === "GET" &&
      pathname &&
      !pathname.startsWith("/api/") &&
      !pathname.startsWith("/webhook/") &&
      !pathname.includes(".")
    ) {
      const html = await readFile(join(process.cwd(), "public", "index.html"), "utf-8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, must-revalidate" });
      return res.end(html);
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    console.error("Request error:", error);
    sendJson(res, 500, { error: error instanceof Error ? error.message : "Internal error" });
  }
}

const server = createServer(handleRequest);

server.listen(PORT, () => {
  console.log("PAYN Nexus gateway running on http://localhost:" + PORT);
  const providers = getAvailableProviders();
  console.log("Available providers: " + (providers.join(", ") || "none"));
  console.log("Default provider: " + (getDefaultProvider() || "none"));
  if (!providers.length) {
    console.warn("No payment provider configured. Payment endpoints will return 503.");
  }
});

export { server };
