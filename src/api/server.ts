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
  const { pathname } = parse(req.url || "", true);
  const method = req.method;

  try {
    // Serve web app
    if ((pathname === "/" || pathname === "/index.html") && method === "GET") {
      const html = await readFile(join(process.cwd(), "public", "index.html"), "utf-8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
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
