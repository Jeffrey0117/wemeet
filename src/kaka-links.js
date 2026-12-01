// 揪咖之間「交換名片」：掃了就算交換（雙向、自動成立），存在 data/kaka-links.json。
// 交換過的人才看得到彼此的 LINE；人脈簿記得在哪一場認識；小聚隔天鈴鐺說「這場認識了幾位」。
const { avatarOf, hasPublicCard } = require("./kaka");

const LINE_ID_RE = /^[A-Za-z0-9._@-]{2,30}$/;

const cleanLineId = (v) => {
  const id = String(v || "").trim().replace(/^@?line\s*id[:：]?\s*/i, "").replace(/\s+/g, "");
  return LINE_ID_RE.test(id) ? id : "";
};

/** LINE ID → 加好友連結（一般 ID 用 ~，官方帳號 @ 開頭用原樣）。 */
const lineUrl = (id) => {
  const clean = cleanLineId(id);
  if (!clean) return "";
  return clean.startsWith("@")
    ? "https://line.me/R/ti/p/" + encodeURIComponent(clean)
    : "https://line.me/ti/p/~" + encodeURIComponent(clean);
};

const samePair = (link, a, b) => (link.a === a && link.b === b) || (link.a === b && link.b === a);

const isConnected = (links, a, b) => (links || []).some((l) => samePair(l, a, b));

/** 兩個人都正取報名、日期最接近今天（且不在未來）的那場：當作「在哪認識」。 */
const metEvent = (a, b, signups, events, today) => {
  const day = today || new Date().toISOString().slice(0, 10);
  const attended = (sub) =>
    new Set((signups || []).filter((s) => s && s.memberSub === sub && s.eventId && !s.waitlisted).map((s) => s.eventId));
  const mine = attended(a);
  const theirs = attended(b);
  const both = (events || []).filter((e) => e && e.date && e.date <= day && mine.has(e.id) && theirs.has(e.id));
  both.sort((x, y) => y.date.localeCompare(x.date));
  return both[0] ? both[0].id : "";
};

/** 新增一筆交換（已經交換過就原樣回傳）。 */
const connect = (links, a, b, at, eventId) => {
  if (!a || !b || a === b || isConnected(links, a, b)) return links || [];
  return [...(links || []), { a, b, at, eventId: eventId || "" }];
};

const disconnect = (links, a, b) => (links || []).filter((l) => !samePair(l, a, b));

const eventLabel = (events, id) => {
  const ev = (events || []).find((e) => e.id === id);
  return ev ? `${ev.date.slice(5).replace("-", "/")} ${ev.title}` : "";
};

/** 我的揪咖：交換過、而且名片還公開的人，新的在前。 */
const myKakas = (sub, links, members, events) =>
  (links || [])
    .filter((l) => l.a === sub || l.b === sub)
    .map((l) => ({ link: l, other: members[l.a === sub ? l.b : l.a] }))
    .filter(({ other }) => hasPublicCard(other))
    .sort((x, y) => String(y.link.at).localeCompare(String(x.link.at)))
    .map(({ link, other }) => ({
      slug: other.slug,
      nickname: other.nickname || "揪咖",
      avatar: avatarOf(other),
      job: other.job || "",
      city: other.city || "",
      lineUrl: lineUrl(other.lineId),
      met: eventLabel(events, link.eventId),
      at: link.at,
    }));

/**
 * 鈴鐺通知：
 * - 有人跟你交換名片（當下）
 * - 小聚隔天：「這場你認識了 N 位揪咖」
 */
const kakaNotices = (sub, links, members, events, today) => {
  const day = today || new Date().toISOString().slice(0, 10);
  const mine = (links || []).filter((l) => l.a === sub || l.b === sub);
  const incoming = mine
    .filter((l) => l.b === sub && members[l.a])
    .map((l) => ({
      id: "kx-" + l.a + "-" + l.at,
      title: "有人跟你交換了名片",
      body: `${members[l.a].nickname || "一位揪咖"} 跟你交換了揪咖名片，到揪咖中心「我的揪咖」看他的名片。`,
      createdAt: l.at,
      kind: "personal",
    }));
  const byEvent = {};
  mine.filter((l) => l.eventId).forEach((l) => { byEvent[l.eventId] = (byEvent[l.eventId] || 0) + 1; });
  const digests = Object.entries(byEvent)
    .map(([eventId, n]) => {
      const ev = (events || []).find((e) => e.id === eventId);
      if (!ev || !ev.date) return null;
      const next = new Date(ev.date + "T00:00:00Z");
      next.setUTCDate(next.getUTCDate() + 1);
      const nextDay = next.toISOString().slice(0, 10);
      if (nextDay > day) return null;
      return {
        id: "kd-" + eventId,
        title: `這場你認識了 ${n} 位揪咖`,
        body: `${eventLabel(events, eventId)} 交換到的名片都在揪咖中心「我的揪咖」，趁還記得去打個招呼。`,
        createdAt: nextDay + "T01:00:00.000Z",
        kind: "personal",
      };
    })
    .filter(Boolean);
  return [...incoming, ...digests];
};

module.exports = { cleanLineId, lineUrl, isConnected, metEvent, connect, disconnect, myKakas, kakaNotices };
