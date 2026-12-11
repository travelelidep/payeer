#!/usr/bin/env node
import { createHmac } from "node:crypto";

function arg(name, fallback = "") {
  const index = process.argv.indexOf("--" + name);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const baseUrl = arg("url", process.env.PAYEER_URL || "http://localhost:3000").replace(/\/$/, "");
const user = arg("user");
const secret = process.env.MINING_REPORT_SECRET || "";

if (!/^0x[0-9a-fA-F]{40}$/.test(user)) {
  console.error("Uso: MINING_REPORT_SECRET=... npm run mining:report -- --user 0x... [--relay N] [--store N] [--uptime N] [--call N] [--reputation N]");
  process.exit(1);
}
if (secret.length < 16) {
  console.error("MINING_REPORT_SECRET debe tener al menos 16 caracteres.");
  process.exit(1);
}

const units = {
  relay: Number(arg("relay", "0")),
  store: Number(arg("store", "0")),
  uptime: Number(arg("uptime", "0")),
  call: Number(arg("call", "0")),
  reputation: Number(arg("reputation", "0")),
};
for (const [name, value] of Object.entries(units)) {
  if (!Number.isSafeInteger(value) || value < 0) {
    console.error(`--${name} debe ser un entero >= 0`);
    process.exit(1);
  }
}

const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const message = [
  user.toLowerCase(),
  nonce,
  units.relay,
  units.store,
  units.uptime,
  units.call,
  units.reputation,
].join(":");
const signature = createHmac("sha256", secret).update(message).digest("hex");

const response = await fetch(`${baseUrl}/api/mining/units`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ user, units, nonce, signature }),
});
console.log(response.status, await response.text());
if (!response.ok) process.exit(1);
