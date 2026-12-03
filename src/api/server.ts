import { createServer, IncomingMessage, ServerResponse } from "http";
import { readFile } from "fs/promises";
import { join } from "path";
import { parse } from "url";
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

function getHeader(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value || "";
}

function parseBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: any) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const { pathname } = parse(req.url || "", true);
  const method = req.method;
  
  try {
    // Serve futuristic web app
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
    
    // Create payment intent
    if (pathname === "/payment-intents" && method === "POST") {
      const body = await parseBody(req);
      const params: CreatePaymentIntentParams = {
        amount: body.amount,
        currency: body.currency || "USD",
        provider: body.provider,
        metadata: body.metadata,
        returnUrl: body.returnUrl,
      };
      
      if (!params.amount || params.amount <= 0) {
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
    
    // Webhook endpoint
    if (pathname?.startsWith("/webhook/") && method === "POST") {
      const provider = pathname.split("/")[2] as PaymentProvider;
      const signature = getHeader(req, "stripe-signature") || 
                        getHeader(req, "orcarail-signature") || 
                        getHeader(req, "circle-signature") || 
                        getHeader(req, "btcpay-signature") || "";
      const body = await parseBody(req);
      
      const event = await handleWebhook(provider, body, signature);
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