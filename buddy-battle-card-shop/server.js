const http = require("http");
const fs = require("fs");
const path = require("path");

const envPath = path.join(__dirname, ".env");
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
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { getSql, migrate, resolveDatabaseUrl } = require("./db");
const { getCard, getPurchaseLabel } = require("./catalog");

const root = path.join(__dirname, "public");
const port = Number(process.env.PORT) || 3005;
const SESSION_COOKIE = "bbshop_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const ADMIN_USERNAME = "Xander";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif"
};

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function setSessionCookie(res, sessionId) {
  const secure = process.env.NODE_ENV === "production";
  const flags = [
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_MS / 1000)}`
  ];
  if (secure) flags.push("Secure");
  res.setHeader("Set-Cookie", flags.join("; "));
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production";
  const flags = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (secure) flags.push("Secure");
  res.setHeader("Set-Cookie", flags.join("; "));
}

function isAdminUsername(username) {
  return username === ADMIN_USERNAME;
}

async function getSessionUser(req) {
  const cookies = parseCookies(req);
  const sessionId = cookies[SESSION_COOKIE];
  if (!sessionId) return null;

  const sql = getSql();
  const rows = await sql`
    SELECT u.id, u.username, u.coins, u.is_admin
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id = ${sessionId} AND s.expires_at > NOW()
    LIMIT 1
  `;
  return rows[0] || null;
}

async function createSession(res, userId) {
  const sessionId = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  const sql = getSql();
  await sql`
    INSERT INTO sessions (id, user_id, expires_at)
    VALUES (${sessionId}, ${userId}, ${expiresAt.toISOString()})
  `;
  setSessionCookie(res, sessionId);
}

function normalizeUsername(value) {
  return String(value || "").trim();
}

function normalizePickupName(value) {
  return String(value || "").trim().slice(0, 64);
}

async function parseJsonBody(req, res) {
  const text = await readBody(req);
  if (!text.trim()) {
    sendJson(res, 400, { error: "Request body required." });
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON." });
    return null;
  }
}

async function handleApi(req, res, urlPath) {
  const sql = getSql();

  if (req.method === "POST" && urlPath === "/api/signup") {
    const body = await parseJsonBody(req, res);
    if (!body) return;
    const username = normalizeUsername(body.username);
    const password = String(body.password || "");
    if (username.length < 2 || username.length > 32) {
      sendJson(res, 400, { error: "Username must be 2–32 characters." });
      return;
    }
    if (password.length < 4) {
      sendJson(res, 400, { error: "Password must be at least 4 characters." });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const isAdmin = isAdminUsername(username);
    try {
      const rows = await sql`
        INSERT INTO users (username, password_hash, is_admin)
        VALUES (${username}, ${passwordHash}, ${isAdmin})
        RETURNING id, username, coins, is_admin
      `;
      const user = rows[0];
      await createSession(res, user.id);
      sendJson(res, 201, {
        user: {
          username: user.username,
          coins: user.coins,
          isAdmin: user.is_admin
        }
      });
    } catch (err) {
      if (String(err.message || "").includes("unique")) {
        sendJson(res, 409, { error: "Username already taken." });
        return;
      }
      throw err;
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/login") {
    const body = await parseJsonBody(req, res);
    if (!body) return;
    const username = normalizeUsername(body.username);
    const password = String(body.password || "");
    const rows = await sql`
      SELECT id, username, password_hash, coins, is_admin
      FROM users WHERE username = ${username} LIMIT 1
    `;
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      sendJson(res, 401, { error: "Invalid username or password." });
      return;
    }
    if (isAdminUsername(username) && !user.is_admin) {
      await sql`UPDATE users SET is_admin = TRUE WHERE id = ${user.id}`;
      user.is_admin = true;
    }
    await createSession(res, user.id);
    sendJson(res, 200, {
      user: {
        username: user.username,
        coins: user.coins,
        isAdmin: user.is_admin
      }
    });
    return;
  }

  if (req.method === "POST" && urlPath === "/api/logout") {
    const cookies = parseCookies(req);
    const sessionId = cookies[SESSION_COOKIE];
    if (sessionId) {
      await sql`DELETE FROM sessions WHERE id = ${sessionId}`;
    }
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && urlPath === "/api/me") {
    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 200, { user: null });
      return;
    }
    sendJson(res, 200, {
      user: {
        username: user.username,
        coins: user.coins,
        isAdmin: user.is_admin
      }
    });
    return;
  }

  if (req.method === "POST" && urlPath === "/api/purchase") {
    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { error: "Sign in to buy cards." });
      return;
    }
    const body = await parseJsonBody(req, res);
    if (!body) return;
    const cardId = String(body.cardId || "");
    const pickupName = normalizePickupName(body.pickupName);
    if (!pickupName) {
      sendJson(res, 400, { error: "Enter the name to give the card to." });
      return;
    }
    const card = getCard(cardId);
    if (!card) {
      sendJson(res, 400, { error: "Unknown card." });
      return;
    }

    const purchaseRows = await sql`
      WITH debit AS (
        UPDATE users
        SET coins = coins - ${card.price}
        WHERE id = ${user.id} AND coins >= ${card.price}
        RETURNING id, coins
      )
      INSERT INTO purchases (
        user_id, buyer_username, pickup_name, card_id, card_name, price, energy
      )
      SELECT
        debit.id,
        ${user.username},
        ${pickupName},
        ${cardId},
        ${getPurchaseLabel(card)},
        ${card.price},
        ${card.energy}
      FROM debit
      RETURNING id, card_name, pickup_name, price, energy, created_at, fulfilled_at,
        (SELECT coins FROM debit LIMIT 1) AS coins
    `;
    if (!purchaseRows.length) {
      sendJson(res, 400, { error: "Not enough coin." });
      return;
    }

    sendJson(res, 200, {
      coins: purchaseRows[0].coins,
      purchase: formatPurchase(purchaseRows[0])
    });
    return;
  }

  if (req.method === "GET" && urlPath === "/api/my-purchases") {
    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { error: "Sign in required." });
      return;
    }
    const rows = await sql`
      SELECT id, card_name, pickup_name, price, energy, created_at, fulfilled_at
      FROM purchases
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
    `;
    sendJson(res, 200, { purchases: rows.map(formatPurchase) });
    return;
  }

  if (urlPath.startsWith("/api/admin/")) {
    const admin = await getSessionUser(req);
    if (!admin?.is_admin) {
      sendJson(res, 403, { error: "Admin only." });
      return;
    }

    if (req.method === "GET" && urlPath === "/api/admin/users") {
      const rows = await sql`
        SELECT username, coins, is_admin, created_at
        FROM users
        ORDER BY username
      `;
      sendJson(res, 200, {
        users: rows.map((row) => ({
          username: row.username,
          coins: row.coins,
          isAdmin: row.is_admin,
          createdAt: row.created_at
        }))
      });
      return;
    }

    const coinsMatch = urlPath.match(/^\/api\/admin\/users\/([^/]+)\/coins$/);
    if (req.method === "POST" && coinsMatch) {
      const username = decodeURIComponent(coinsMatch[1]);
      const body = await parseJsonBody(req, res);
      if (!body) return;
      const coins = Number(body.coins);
      if (!Number.isInteger(coins) || coins < 0 || coins > 999999) {
        sendJson(res, 400, { error: "Coins must be a whole number from 0 to 999999." });
        return;
      }
      const rows = await sql`
        UPDATE users
        SET coins = ${coins}
        WHERE username = ${username}
        RETURNING username, coins
      `;
      if (!rows.length) {
        sendJson(res, 404, { error: "User not found." });
        return;
      }
      sendJson(res, 200, {
        user: { username: rows[0].username, coins: rows[0].coins }
      });
      return;
    }

    if (req.method === "GET" && urlPath === "/api/admin/purchases") {
      const rows = await sql`
        SELECT id, buyer_username, pickup_name, card_name, price, energy, created_at, fulfilled_at
        FROM purchases
        ORDER BY created_at DESC
        LIMIT 200
      `;
      sendJson(res, 200, { purchases: rows.map(formatPurchase) });
      return;
    }

    const fulfillMatch = urlPath.match(/^\/api\/admin\/purchases\/(\d+)\/fulfill$/);
    if (req.method === "POST" && fulfillMatch) {
      const purchaseId = Number(fulfillMatch[1]);
      const rows = await sql`
        DELETE FROM purchases
        WHERE id = ${purchaseId}
        RETURNING id
      `;
      if (!rows.length) {
        sendJson(res, 404, { error: "Purchase not found." });
        return;
      }
      sendJson(res, 200, { deleted: true, id: rows[0].id });
      return;
    }
  }

  sendJson(res, 404, { error: "Not found" });
}

function formatPurchase(row) {
  return {
    id: row.id,
    cardName: row.card_name,
    pickupName: row.pickup_name,
    buyerUsername: row.buyer_username,
    price: row.price,
    energyColumn: row.energy || null,
    createdAt: row.created_at,
    fulfilledAt: row.fulfilled_at,
    fulfilled: Boolean(row.fulfilled_at)
  };
}

function serveStatic(req, res, urlPath) {
  if (urlPath === "/") urlPath = "/index.html";

  const resolvedPath = path.resolve(path.join(root, urlPath.replace(/^\/+/, "")));
  if (!resolvedPath.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolvedPath, (err, data) => {
    if (err) {
      res.writeHead(err.code === "ENOENT" ? 404 : 500);
      res.end(err.code === "ENOENT" ? "Not found" : "Server error");
      return;
    }
    const ext = path.extname(resolvedPath);
    res.writeHead(200, {
      "Content-Type": types[ext] || "application/octet-stream",
      "Cache-Control": [".html", ".js", ".css"].includes(ext)
        ? "no-store, no-cache, must-revalidate"
        : "public, max-age=86400"
    });
    res.end(data);
  });
}

async function handler(req, res) {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);

  if (urlPath === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }

  if (urlPath.startsWith("/api/")) {
    try {
      if (!resolveDatabaseUrl()) {
        sendJson(res, 503, { error: "Database not configured." });
        return;
      }
      await handleApi(req, res, urlPath);
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Server error." });
    }
    return;
  }

  serveStatic(req, res, urlPath);
}

async function start() {
  if (!resolveDatabaseUrl()) {
    console.warn("DATABASE_URL is not set — API routes will return 503 until configured.");
  } else {
    await migrate();
    console.log("Database ready.");
  }

  http.createServer(handler).listen(port, "0.0.0.0", () => {
    console.log(`Buddy Battle Card Shop listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});