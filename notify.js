// POP TRADE Academy — የቴሌግራም ማሳወቂያ (Vercel Serverless Function)
// ሚስጥሮቹ በVercel Environment Variables ውስጥ ብቻ ናቸው፦ TG_TOKEN, TG_CHAT
const FB_API_KEY = "AIzaSyBKi6xyx9TTCZxyK24mI7Ddj2xIE_bqArg"; // የFirebase ዌብ ቁልፍ (ይፋ ቢሆን ችግር የለውም)
const last = new Map(); // ቀላል ገደብ፦ አንድ ተጠቃሚ በ5 ሰከንድ አንድ ጊዜ

const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").slice(0, n);
const phoneOf = email => { const m = String(email || "").match(/^(\d+)@/); if (!m) return ""; const d = m[1]; return d.startsWith("251") ? "0" + d.slice(3) : d; };

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const { TG_TOKEN, TG_CHAT } = process.env;
  if (!TG_TOKEN || !TG_CHAT) return res.status(500).json({ ok: false, error: "not configured" });
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { idToken, type, data = {} } = body || {};
  if (!idToken || !["signup", "payment", "chat", "booking"].includes(type)) return res.status(400).json({ ok: false });

  // ጥያቄው ከገባ ተጠቃሚ መሆኑን በFirebase እናረጋግጣለን
  let user;
  try {
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_API_KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) });
    const j = await r.json(); user = j.users && j.users[0];
  } catch (e) {}
  if (!user) return res.status(401).json({ ok: false });

  const now = Date.now(), key = user.localId + ":" + type;
  if (now - (last.get(key) || 0) < 5000) return res.status(429).json({ ok: false });
  last.set(key, now);

  const name = clip(user.displayName || data.name || "ተማሪ", 60), phone = phoneOf(user.email);
  let text;
  if (type === "signup") text = `🆕 አዲስ ተማሪ ተመዝግቧል\n👤 ${name}\n📞 ${phone}`;
  else if (type === "payment") text = `💰 አዲስ ክፍያ — ማጽደቅ ይጠብቃል\n👤 ${name}\n📞 ${phone}\n📦 ዕቅድ፦ ${clip(data.plan, 10).toUpperCase()}\n💵 መጠን፦ ${clip(data.amount, 12)} ብር\n🏦 በ፦ ${clip(data.method, 40)}\n🧾 Txn፦ ${clip(data.txn, 60) || "—"}${data.photo ? "\n🖼 የደረሰኝ ፎቶ ተያይዟል (Owner Panel ላይ ይመልከቱ)" : ""}\n\n👉 Owner Panel → ክፍያዎች`;
  else if (type === "booking") text = `🎯 አዲስ የ1-ለ-1 ሜንተርሺፕ ጥያቄ\n👤 ${name} (${phone})\n📚 ርዕስ፦ ${clip(data.topic, 60)}\n🕒 የሚመቸው፦ ${clip(data.pref, 80)}\n📞 ${clip(data.contact, 60)}\n\n👉 Owner Panel → ቀጠሮዎች`;
  else text = `💬 አዲስ መልዕክት በማህበረሰብ ቻት\n👤 ${name} (${phone})\n\n${clip(data.text, 300)}`;

  try {
    const t = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: TG_CHAT, text, disable_web_page_preview: true }) });
    return res.status(t.ok ? 200 : 502).json({ ok: t.ok });
  } catch (e) { return res.status(502).json({ ok: false }); }
};
