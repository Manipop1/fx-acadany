// POP TRADE Academy — የቴሌግራም ማሳወቂያ (Vercel Serverless Function)
// ሚስጥሮቹ በVercel Environment Variables ውስጥ ብቻ ናቸው፦ TG_TOKEN, TG_CHAT
const FB_API_KEY = "AIzaSyBKi6xyx9TTCZxyK24mI7Ddj2xIE_bqArg"; // የFirebase ዌብ ቁልፍ (ይፋዊ ነው፤ ሚስጥር አይደለም)
const last = new Map(); // ተመሳሳይ ተጠቃሚ በ5 ሰከንድ ውስጥ ደጋግሞ እንዳይልክ

const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").slice(0, n);
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const phoneOf = email => { const m = String(email || "").match(/^(\d+)@/); if (!m) return ""; const d = m[1]; return d.startsWith("251") ? "0" + d.slice(3) : d; };
const timeET = () => new Date().toLocaleString("en-GB", { timeZone: "Africa/Addis_Ababa", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const { TG_TOKEN, TG_CHAT } = process.env;
  if (!TG_TOKEN || !TG_CHAT) return res.status(500).json({ ok: false, error: "not configured" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { idToken, type, data = {} } = body || {};
  if (!idToken || !["signup", "payment", "chat"].includes(type)) return res.status(400).json({ ok: false });

  // ጥያቄው ከተመዘገበ ተጠቃሚ መሆኑን በFirebase እናረጋግጣለን
  let user;
  try {
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_API_KEY, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken })
    });
    const j = await r.json();
    user = j.users && j.users[0];
  } catch (e) { return res.status(502).json({ ok: false }); }
  if (!user) return res.status(401).json({ ok: false });

  const now = Date.now(), key = user.localId + ":" + type;
  if (last.get(key) > now - 5000) return res.status(429).json({ ok: false });
  last.set(key, now);

  const name = esc(clip(user.displayName || data.name || "ስም የለም", 60));
  const contact = esc(phoneOf(user.email) || clip(user.email, 80) || "—");
  let text;
  if (type === "signup") {
    text = `🆕 <b>አዲስ ተማሪ ተመዝግቧል</b>\n\n👤 ${name}\n📱 ${contact}\n🕒 ${timeET()}`;
  } else if (type === "payment") {
    text = `💳 <b>አዲስ የVIP ክፍያ ጥያቄ</b>\n\n👤 ${name}\n📱 ${contact}\n📦 ፕላን፦ ${esc(clip(data.plan, 40))}\n💰 መጠን፦ ${esc(clip(data.amount, 20))} ብር\n🏦 በ፦ ${esc(clip(data.method, 30))}\n🧾 Txn፦ ${esc(clip(data.txn, 60))}\n📷 ደረሰኝ፦ ${data.photo ? "አለ" : "የለም"}\n🕒 ${timeET()}\n\n👉 Owner Panel ላይ ገብተህ አረጋግጥ`;
  } else {
    text = `💬 <b>አዲስ አስተያየት</b>\n\n👤 ${name}\n📝 ${esc(clip(data.text, 300))}\n🕒 ${timeET()}`;
  }

  try {
    const t = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text, parse_mode: "HTML", disable_web_page_preview: true })
    });
    const tj = await t.json();
    return res.status(tj.ok ? 200 : 502).json({ ok: !!tj.ok });
  } catch (e) { return res.status(502).json({ ok: false }); }
};
