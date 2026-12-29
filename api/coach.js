// POP TRADE Academy — AI ኮች (Gemini)። ቁልፉ በVercel Environment Variables ውስጥ ብቻ፦ GEMINI_KEY
const FB_API_KEY = "AIzaSyBKi6xyx9TTCZxyK24mI7Ddj2xIE_bqArg"; // የFirebase ዌብ ቁልፍ (ይፋ ቢሆን ችግር የለውም)
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"].filter(Boolean);
const DAILY = +(process.env.COACH_DAILY || 20);
const used = new Map();

const SYS = {
  am: "አንተ የPOP TRADE Forex Academy (Mani Pop) AI ኮች ነህ። በቀላል፣ ግልጽ አማርኛ መልስ። ስለ Forex መሰረታዊ ነገሮች፣ Price Action፣ SMC/ICT፣ የስጋት አስተዳደር እና የትሬዲንግ ሳይኮሎጂ አስተምር። የቴክኒክ ቃላትን (Stop Loss፣ Lot፣ Pip) በእንግሊዝኛ ማቆየት ትችላለህ። መልስህ አጭር ይሁን (ቢበዛ 8 መስመር)፣ ምሳሌ ስጥ። ሲግናል፣ 'አሁን ግዛ/ሽጥ' ወይም የትርፍ ዋስትና በፍጹም አትስጥ፤ ይሄ ትምህርታዊ መረጃ እንጂ የገንዘብ ምክር እንዳልሆነ አስታውስ። ስጋትን (1–2%) እና Stop Loss አጽንኦት ስጥ። ከForex/ትሬዲንግ ውጪ ጥያቄ ሲመጣ በትህትና ወደ ርዕሱ መልሰው።",
  en: "You are the AI coach of POP TRADE Forex Academy (Mani Pop). Answer in simple, clear English. Teach Forex basics, price action, SMC/ICT, risk management and trading psychology. Keep answers short (max 8 lines) with an example. Never give signals, 'buy/sell now' calls or profit guarantees; remind that this is education, not financial advice. Stress 1–2% risk and stop losses. Politely steer off-topic questions back to trading."
};

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const key = process.env.GEMINI_KEY;
  if (!key) { console.error("coach: GEMINI_KEY missing"); return res.status(503).json({ ok: false, error: "GEMINI_KEY missing" }); }
  let body = req.body; if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { idToken, msgs = [], lang } = body || {};
  if (!idToken) return res.status(401).json({ ok: false });
  let user;
  try { const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_API_KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) }); const j = await r.json(); user = j.users && j.users[0]; } catch (e) {}
  if (!user) { console.error("coach: login token rejected"); return res.status(401).json({ ok: false, error: "login" }); }

  const day = new Date().toISOString().slice(0, 10), k = user.localId + ":" + day, n = used.get(k) || 0;
  if (n >= DAILY) return res.status(429).json({ ok: false });
  used.set(k, n + 1);

  const contents = (Array.isArray(msgs) ? msgs : []).slice(-8).map(m => ({ role: m && m.r === "u" ? "user" : "model", parts: [{ text: String((m && m.t) || "").slice(0, 1500) }] })).filter(m => m.parts[0].text && m.parts[0].text !== "…");
  while (contents.length && contents[0].role !== "user") contents.shift();
  if (!contents.length) return res.status(400).json({ ok: false });
  let lastErr = "no model";
  for (const MODEL of MODELS) {
    try {
      const gen = { temperature: 0.5, maxOutputTokens: 2048 };
      if (/2\.5/.test(MODEL)) gen.thinkingConfig = { thinkingBudget: 0 };
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYS[lang === "en" ? "en" : "am"] }] }, contents, generationConfig: gen }) });
      const d = await r.json().catch(() => ({}));
      const parts = (((d.candidates || [])[0] || {}).content || {}).parts || [];
      const text = parts.filter(p => !p.thought).map(p => p.text || "").join("").trim();
      if (text) return res.status(200).json({ ok: true, text });
      lastErr = (d.error && d.error.message) || ("no text, finish=" + (((d.candidates || [])[0] || {}).finishReason || "?"));
      console.error("coach: gemini", MODEL, r.status, lastErr);
      if (r.status !== 404 && r.status !== 400) break;
    } catch (e) { lastErr = "network"; console.error("coach: fetch failed", MODEL, e && e.message); }
  }
  return res.status(502).json({ ok: false, error: String(lastErr).slice(0, 200) });
};
