// 有人報名 → 用 Telegram 通知揪編（跟 CloudPipe 部署通知同一隻 bot）
// .env：TELEGRAM_BOT_TOKEN、TELEGRAM_CHAT_ID；TELEGRAM_PROXY 有設就走 proxy。沒設就什麼都不做。

const signupMessage = (event, entry, { count, waitlist }) => {
  const who = entry.contact ? `${entry.name}（${entry.contact}）` : entry.name;
  const lines = [`🔔 新報名｜${event.title}`, `${event.date} ${event.time || ""}`.trim(), "", who + (entry.waitlisted ? "（候補）" : "")];
  if (Array.isArray(entry.picks) && entry.picks.length) lines.push("→ " + entry.picks.join("、"));
  const asks = Array.isArray(event.asks) ? event.asks : [];
  (entry.answers || []).forEach((a, i) => {
    if (a && asks[i]) lines.push("", asks[i].label + "\n" + a);
  });
  lines.push("", `目前 ${count} 人` + (waitlist ? `，候補 ${waitlist} 人` : ""));
  return lines.join("\n");
};

const createTgNotifier = ({ token, chatId, base = "https://api.telegram.org", fetchImpl = fetch }) => async (text) => {
  if (!token || !chatId) return;
  try {
    await fetchImpl(`${base.replace(/\/$/, "")}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
  } catch (err) {
    console.error("[tg-notify] 送不出去：", err.message);
  }
};

module.exports = { signupMessage, createTgNotifier };
