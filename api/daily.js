// POP TRADE Academy — የየቀኑ ማታ ማጠቃለያ ወደ ቴሌግራም (Vercel Cron፣ በየቀኑ 3:00 ማታ የኢትዮጵያ ሰዓት)
// Environment Variables፦ TG_TOKEN, TG_CHAT, FIREBASE_DB_SECRET (Database secret), CRON_SECRET
const DB = "https://pop-trader-v13-default-rtdb.firebaseio.com/academy";
const DAY = 24 * 3600 * 1000;

// የFirebase push ID የመጀመሪያዎቹ 8 ፊደሎች የተፈጠረበትን ሰዓት ይይዛሉ
const PUSH = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
const pushTime = id => { let t = 0; for (let i = 0; i < 8; i++) { const v = PUSH.indexOf(id[i]); if (v < 0) return 0; t = t * 64 + v; } return t; };

module.exports = async (req, res) => {
  const { TG_TOKEN, TG_CHAT, FIREBASE_DB_SECRET, CRON_SECRET } = process.env;
  if (CRON_SECRET && req.headers.authorization !== "Bearer " + CRON_SECRET) return res.status(401).json({ ok: false });
  if (!TG_TOKEN || !TG_CHAT || !FIREBASE_DB_SECRET) return res.status(500).json({ ok: false, error: "not configured" });

  const get = async (path, q = "") => {
    const r = await fetch(`${DB}/${path}.json?auth=${encodeURIComponent(FIREBASE_DB_SECRET)}${q}`);
    if (!r.ok) throw new Error(path + " " + r.status);
    return (await r.json()) || {};
  };
  const now = Date.now(), since = now - DAY, week = now - 7 * DAY;

  try {
    const [users, plans, chat, payUids] = await Promise.all([
      get("users"),
      get("plans"),
      get("chat", `&orderBy=%22createdAt%22&startAt=${since}`),
      get("payments", "&shallow=true")
    ]);

    const userList = Object.values(users);
    const newUsers = userList.filter(u => u && u.createdAt >= since);
    const vipActive = Object.values(plans).filter(p => p && p.until > now).length;
    const chatCount = Object.keys(chat).length;

    // ያለፉት 7 ቀናት ክፍያዎች (ደረሰኝ ፎቶውን ሳናወርድ)
    let payToday = [], pendingWeek = 0, approvedToday = 0;
    for (const uid of Object.keys(payUids)) {
      const ids = Object.keys(await get("payments/" + uid, "&shallow=true")).filter(id => pushTime(id) >= week);
      for (const id of ids) {
        const base = `payments/${uid}/${id}/`;
        const [status, plan, amount, reviewedAt] = await Promise.all(["status", "plan", "amount", "reviewedAt"].map(k => get(base + k).catch(() => null)));
        if (status === "pending") pendingWeek++;
        if (pushTime(id) >= since) payToday.push({ plan, amount: Number(amount) || 0 });
        if (status === "approved" && reviewedAt >= since) approvedToday++;
      }
    }
    const payTotal = payToday.reduce((s, p) => s + p.amount, 0);

    const date = new Date().toLocaleDateString("en-GB", { timeZone: "Africa/Addis_Ababa", day: "2-digit", month: "short", year: "numeric" });
    const names = newUsers.slice(0, 10).map(u => "  • " + String(u.name || "ስም የለም").slice(0, 40).replace(/[<>&]/g, "")).join("\n");
    const text =
`📊 <b>የዛሬ ማጠቃለያ — ${date}</b>

🆕 አዲስ ተማሪዎች፦ <b>${newUsers.length}</b>${names ? "\n" + names : ""}
💳 የVIP ክፍያ ጥያቄዎች፦ <b>${payToday.length}</b>${payTotal ? ` (${payTotal.toLocaleString()} ብር)` : ""}
✅ ዛሬ የፀደቁ ክፍያዎች፦ <b>${approvedToday}</b>
⏳ የሚጠብቁ ክፍያዎች (7 ቀን)፦ <b>${pendingWeek}</b>
💬 አስተያየቶች፦ <b>${chatCount}</b>

👥 ጠቅላላ ተማሪዎች፦ ${userList.length}
⭐ ንቁ VIP አባላት፦ ${vipActive}${pendingWeek ? "\n\n👉 የሚጠብቁ ክፍያዎችን Owner Panel ላይ አረጋግጥ" : ""}`;

    const t = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text, parse_mode: "HTML" })
    });
    const tj = await t.json();
    return res.status(tj.ok ? 200 : 502).json({ ok: !!tj.ok });
  } catch (e) {
    return res.status(502).json({ ok: false, error: String(e.message || e) });
  }
};
