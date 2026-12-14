import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { neon } from "@neondatabase/serverless";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}

const base = process.env.BASE_URL || "http://127.0.0.1:3005";
const sql = neon(process.env.DATABASE_URL);

async function req(path, { method = "GET", body, cookie } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((c) => c.startsWith("bbshop_session="));
  return { status: res.status, json, cookie: session ? session.split(";")[0] : cookie };
}

const buyer = `buyer_${Date.now()}`;
const signup = await req("/api/signup", {
  method: "POST",
  body: { username: buyer, password: "testpass123" }
});
if (signup.status !== 201) throw new Error(JSON.stringify(signup.json));

await sql`UPDATE users SET coins = 30 WHERE username = ${buyer}`;

const buy = await req("/api/purchase", {
  method: "POST",
  cookie: signup.cookie,
  body: { cardId: "portal_mage", pickupName: "Jamie" }
});
if (buy.status !== 200) throw new Error(JSON.stringify(buy.json));

const xander = await req("/api/signup", {
  method: "POST",
  body: { username: "Xander", password: "Creator" }
});
let adminCookie = xander.cookie;
if (xander.status === 409) {
  const login = await req("/api/login", {
    method: "POST",
    body: { username: "Xander", password: "Creator" }
  });
  adminCookie = login.cookie;
}

const adminList = await req("/api/admin/purchases", { cookie: adminCookie });
const target = adminList.json.purchases?.find(
  (p) => p.pickupName === "Jamie" && p.cardName === "Portal mage"
);
if (!target) throw new Error("Expected pending admin purchase");

const fulfill = await req(`/api/admin/purchases/${target.id}/fulfill`, {
  method: "POST",
  cookie: adminCookie
});
if (fulfill.status !== 200 || !fulfill.json.deleted) {
  throw new Error(JSON.stringify(fulfill.json));
}

const afterAdmin = await req("/api/admin/purchases", { cookie: adminCookie });
if (afterAdmin.json.purchases?.some((p) => p.id === target.id)) {
  throw new Error("Fulfilled order should be removed from admin list");
}

const afterBuyer = await req("/api/my-purchases", { cookie: signup.cookie });
if (afterBuyer.json.purchases?.some((p) => p.id === target.id)) {
  throw new Error("Fulfilled order should be removed from buyer checklist");
}

console.log("flow ok", { buyer, purchaseId: target.id, coinsLeft: buy.json.coins });