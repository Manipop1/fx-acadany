// POP TRADE Academy — የዋጋ ማንቂያ (Price Alerts)፦ ዋጋ ሲደርስ በTelegram እና በስልክ ኖቲፊኬሽን ያሳውቃል።
// ሚስጥሮቹ በVercel Environment Variables ውስጥ ብቻ፦
//   FIREBASE_SA   — የFirebase Service Account JSON (ሙሉውን)
//   TWELVE_KEY    — የTwelve Data ነጻ API ቁልፍ (የዋጋ ምንጭ)
//   TG_TOKEN      — የቴሌግራም ቦት (አስቀድሞ ያለ)
//   VAPID_PUBLIC / VAPID_PRIVATE — የስልክ ኖቲፊኬሽን ቁልፎች
// በየ5–10 ደቂቃ ይህ ሊንክ ይጠራል (cron-job.org)፦ https://fxacadamy.vercel.app/api/alerts?run=1
const crypto = require("crypto");
const FB_API_KEY = "AIzaSyBKi6xyx9TTCZxyK24mI7Ddj2xIE_bqArg";
const DB = "https://pop-trader-v13-default-rtdb.firebaseio.com/academy";
const SYMS = ["EUR/USD", "GBP/USD", "USD/JPY", "XAU/USD", "AUD/USD", "USD/CAD", "USD/CHF", "NZD/USD", "GBP/JPY", "EUR/JPY", "BTC/USD"];
const SITE = "https://fxacadamy.vercel.app";
const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

/* ---------- Firebase (ከService Account ጋር) ---------- */
let TOK = null;
async function token() {
  if (TOK && TOK.exp > Date.now() + 60e3) return TOK.t;
  const sa = JSON.parse(process.env.FIREBASE_SA || "{}");
  if (!sa.client_email || !sa.private_key) throw new Error("FIREBASE_SA missing");
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = b64u(crypto.sign("RSA-SHA256", Buffer.from(head + "." + claim), sa.private_key));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + head + "." + claim + "." + sig });
  const j = await r.json();
  if (!j.access_token) throw new Error("token: " + (j.error_description || j.error || r.status));
  TOK = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return TOK.t;
}
async function db(method, path, body) {
  const r = await fetch(`${DB}/${path}.json?access_token=${await token()}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error("db " + method + " " + path + " " + r.status);
  return r.json();
}

/* ---------- Telegram ---------- */
const tg = (m, p) => fetch(`https://api.telegram.org/bot${process.env.TG_TOKEN}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p || {}) }).then(r => r.json()).catch(() => ({}));
async function linkTelegram() {
  if (!process.env.TG_TOKEN) return 0;
  const off = (await db("GET", "sys/tgOffset")) || 0;
  const u = await tg("getUpdates", { offset: off, timeout: 0, allowed_updates: ["message"] });
  if (!u.ok) { if (u.error_code) console.error("alerts: getUpdates", u.error_code, u.description); return 0; }
  let last = off, n = 0;
  for (const up of u.result || []) {
    last = up.update_id + 1;
    const m = up.message; if (!m || !m.text || !m.chat) continue;
    const code = (m.text.match(/^\/start\s+([A-Za-z0-9]{6,20})/) || [])[1];
    if (!code) { if (/^\/start/.test(m.text)) await tg("sendMessage", { chat_id: m.chat.id, text: "👋 POP TRADE Academy\nማንቂያዎችን ለማግኘት ሳይቱ ላይ «🔔 የዋጋ ማንቂያ» ገጽ ውስጥ «Telegram አገናኝ» የሚለውን ተጫን።\n" + SITE + "/#/alerts" }); continue; }
    const uid = await db("GET", "tgCode/" + code);
    if (!uid) { await tg("sendMessage", { chat_id: m.chat.id, text: "❌ ኮዱ ጊዜው አልፎበታል። ሳይቱ ላይ እንደገና «Telegram አገናኝ» ተጫን።" }); continue; }
    await db("PUT", "tgLink/" + uid, m.chat.id); await db("DELETE", "tgCode/" + code); n++;
    await tg("sendMessage", { chat_id: m.chat.id, text: "✅ ተገናኝቷል! የዋጋ ማንቂያዎችህ ከአሁን ጀምሮ እዚህ ይደርሱሃል። — POP TRADE Academy" });
  }
  if (last !== off) await db("PUT", "sys/tgOffset", last);
  return n;
}

/* ---------- Web Push (VAPID + aes128gcm, RFC 8291/8292) ---------- */
function vapidAuth(endpoint) {
  const jwk = JSON.parse(process.env.VAPID_PRIVATE || "{}");
  const key = crypto.createPrivateKey({ key: jwk, format: "jwk" });
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claim = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:admin@poptrade.academy" }));
  const sig = b64u(crypto.sign("sha256", Buffer.from(head + "." + claim), { key, dsaEncoding: "ieee-p1363" }));
  return `vapid t=${head}.${claim}.${sig}, k=${process.env.VAPID_PUBLIC}`;
}
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
function encrypt(sub, payload) {
  const uaPub = unb64u(sub.p256dh), authSecret = unb64u(sub.auth);
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const asPub = ecdh.getPublicKey(), shared = ecdh.computeSecret(uaPub);
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub, Buffer.from([1])]));
  const salt = crypto.randomBytes(16), prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
}
async function push(sub, msg) {
  if (!process.env.VAPID_PRIVATE || !process.env.VAPID_PUBLIC) return 0;
  try {
    const r = await fetch(sub.endpoint, { method: "POST", headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high", Authorization: vapidAuth(sub.endpoint) }, body: encrypt(sub, JSON.stringify(msg)) });
    if (r.status === 404 || r.status === 410) return -1;
    if (!r.ok) console.error("alerts: push", r.status, (await r.text()).slice(0, 150));
    return r.ok ? 1 : 0;
  } catch (e) { console.error("alerts: push failed", e.message); return 0; }
}

/* ---------- ለአንድ ተማሪ መላክ ---------- */
async function notifyUser(uid, title, body) {
  let sent = 0; const info = [];
  const chat = await db("GET", "tgLink/" + uid).catch(e => { info.push("tgLink read: " + e.message); return null; });
  if (!chat) info.push("telegram: not linked");
  else if (!process.env.TG_TOKEN) info.push("telegram: TG_TOKEN missing");
  else { const r = await tg("sendMessage", { chat_id: chat, text: title + "\n" + body }); if (r.ok) { sent++; info.push("telegram: ok"); } else { info.push("telegram: " + (r.description || "error")); console.error("alerts: tg send", r.error_code, r.description); } }
  const subs = (await db("GET", "push/" + uid).catch(e => { info.push("push read: " + e.message); return null; })) || {};
  if (!Object.keys(subs).length) info.push("push: no device");
  for (const [k, s] of Object.entries(subs)) {
    const ok = await push(s, { title, body, url: SITE + "/#/alerts" });
    if (ok === -1) { info.push("push: expired"); await db("DELETE", `push/${uid}/${k}`).catch(() => {}); } else { sent += ok; info.push("push: " + (ok ? "ok" : "failed")); }
  }
  console.log("alerts: notify", uid.slice(0, 6), info.join(" | "));
  return { sent, info };
}

/* ---------- ዋጋዎች ---------- */
async function prices(list) {
  const key = process.env.TWELVE_KEY; if (!key || !list.length) return {};
  const r = await fetch(`https://api.twelvedata.com/price?symbol=${encodeURIComponent(list.join(","))}&apikey=${key}`);
  const j = await r.json().catch(() => ({})), out = {};
  if (list.length === 1) { if (j.price) out[list[0]] = +j.price; else console.error("alerts: price", JSON.stringify(j).slice(0, 150)); }
  else for (const s of list) { if (j[s] && j[s].price) out[s] = +j[s].price; else if (j[s]) console.error("alerts: price", s, JSON.stringify(j[s]).slice(0, 120)); }
  if (j.status === "error") console.error("alerts: price", j.message);
  return out;
}
const fmt = (s, p) => (s.includes("JPY") ? p.toFixed(3) : s === "XAU/USD" || s === "BTC/USD" ? p.toFixed(2) : p.toFixed(5));

async function run() {
  const now = Date.now(), lastRun = (await db("GET", "sys/alertRun")) || 0;
  if (now - lastRun < 4 * 60e3) return { skipped: true };
  await db("PUT", "sys/alertRun", now);
  const linked = await linkTelegram().catch(e => { console.error("alerts: link", e.message); return 0; });
  const all = (await db("GET", "alerts")) || {};
  const active = [];
  for (const [uid, list] of Object.entries(all)) for (const [id, a] of Object.entries(list || {})) if (a && a.on && SYMS.includes(a.sym) && +a.price > 0) active.push({ uid, id, ...a });
  const d = new Date(now), weekend = (d.getUTCDay() === 6) || (d.getUTCDay() === 0 && d.getUTCHours() < 21) || (d.getUTCDay() === 5 && d.getUTCHours() >= 22);
  const need = [...new Set(active.map(a => a.sym))].filter(s => !weekend || s === "BTC/USD");
  const P = await prices(need);
  if (Object.keys(P).length) { const cache = {}; for (const [s, p] of Object.entries(P)) cache[s.replace("/", "")] = { p, ts: now }; await db("PATCH", "sys/prices", cache); }
  let fired = 0;
  for (const a of active) {
    const p = P[a.sym]; if (p == null) continue;
    if ((a.dir === "up" && p >= +a.price) || (a.dir === "down" && p <= +a.price)) {
      await db("PATCH", `alerts/${a.uid}/${a.id}`, { on: false, firedAt: now, firedPrice: p });
      await notifyUser(a.uid, `🔔 ${a.sym} ${a.dir === "up" ? "▲" : "▼"} ${fmt(a.sym, +a.price)}`, `ዋጋው ደርሷል፦ ${fmt(a.sym, p)}${a.note ? "\n📝 " + String(a.note).slice(0, 120) : ""}\n— POP TRADE Academy (ይህ ማንቂያ ብቻ ነው፣ የትሬድ ምክር አይደለም)`);
      fired++;
    }
  }
  return { active: active.length, symbols: need.length, prices: Object.keys(P).length, fired, linked };
}

module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    if (q.hist) {
      const sym = String(q.hist).toUpperCase(), iv = { "15m": "15min", "1h": "1h", "4h": "4h" }[q.tf] || "1h";
      if (!["XAU/USD", "EUR/USD", "GBP/USD", "USD/JPY", "BTC/USD"].includes(sym) || !process.env.TWELVE_KEY) return res.status(400).json({ ok: false });
      const live = q.live === "1";
      const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=${iv}&outputsize=${live ? 300 : 5000}&apikey=${process.env.TWELVE_KEY}`);
      const j = await r.json().catch(() => ({}));
      if (!Array.isArray(j.values) || !j.values.length) { console.error("alerts: hist", sym, iv, j.message || j.status); return res.status(502).json({ ok: false, error: String(j.message || "no data").slice(0, 120) }); }
      const dp = sym.includes("JPY") ? 3 : sym === "XAU/USD" || sym === "BTC/USD" ? 2 : 5, rd = v => +(+v).toFixed(dp);
      const c = j.values.slice().reverse().map(v => [rd(v.open), rd(v.high), rd(v.low), rd(v.close)]);
      res.setHeader("Cache-Control", live ? "public, s-maxage=600, stale-while-revalidate=300" : "public, s-maxage=43200, stale-while-revalidate=86400");
      return res.status(200).json({ ok: true, sym, tf: q.tf, live, at: (j.values[0] || {}).datetime || "", c });
    }
    if (q.vapid) return res.status(200).json({ ok: true, key: process.env.VAPID_PUBLIC || "" });
    if (q.bot) { const r = process.env.TG_TOKEN ? await tg("getMe") : {}; return res.status(200).json({ ok: !!r.ok, username: (r.result || {}).username || "" }); }
    if (q.run) return res.status(200).json({ ok: true, ...(await run()) });
    if (req.method === "POST") {
      let body = req.body; if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      const { idToken, test } = body || {};
      if (!idToken) { console.error("alerts: test without login token"); return res.status(401).json({ ok: false, error: "login" }); }
      const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_API_KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) });
      const user = ((await r.json()).users || [])[0];
      if (!user) { console.error("alerts: test token rejected"); return res.status(401).json({ ok: false, error: "login" }); }
      if (test) { await linkTelegram().catch(() => 0); const n = await notifyUser(user.localId, "🔔 የሙከራ ማንቂያ", "ማንቂያዎችህ በትክክል እየደረሱ ነው ✅ — POP TRADE Academy"); return res.status(200).json({ ok: true, sent: n.sent, info: n.info }); }
    }
    console.error("alerts: bad request", req.method); return res.status(400).json({ ok: false, error: "bad request" });
  } catch (e) { console.error("alerts:", e.message); return res.status(500).json({ ok: false, error: String(e.message).slice(0, 120) }); }
};
