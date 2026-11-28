// 投稿給揪可樂：只有登入會員能投；後台回應並勾選公開，公開的才出現在首頁。
// 每篇記下投稿會員與 IP、瀏覽器（只給後台看），有人亂搞查得到是誰。
// 資料存在 data/mailbox.json（不進 git）。
const crypto = require("crypto");

const MAX_Q = 1000;
const MAX_TOPIC = 40;
const MAX_NICK = 12;
const MAX_ANSWER = 1000;
const MIN_Q = 20; // 要認真寫的信，不收一句話的問題
const MAX_ITEMS = 2000; // 收件匣上限，防止被灌爆硬碟
const PUBLIC_LIMIT = 60;

const clean = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

// 回傳 { ok, q, nick } 或 { ok:false, error, spam? }
const validateSubmission = (body) => {
  if (clean(body.website, 200)) return { ok: false, spam: true, error: "spam" }; // 隱藏欄位，人類看不到
  const q = clean(body.q, MAX_Q);
  if (q.length < MIN_Q) return { ok: false, error: `再多寫一點，至少 ${MIN_Q} 個字` };
  return { ok: true, q, nick: clean(body.nick, MAX_NICK), topic: clean(body.topic, MAX_TOPIC) };
};

// who = { ip, ua, user }，user 是 LetMeUse 驗過的 claims
const newEntry = ({ q, nick, topic }, now, who) => ({
  id: crypto.randomBytes(6).toString("hex"),
  topic: topic || "",
  q,
  nick,
  createdAt: now,
  memberSub: clean(who.user.sub, 80),
  memberEmail: clean(who.user.email, 120),
  memberName: clean(who.user.name, 60),
  ip: clean(who.ip, 64),
  ua: clean(who.ua, 200),
  answer: "",
  answeredAt: null,
  published: false,
});

const publicView = (items) =>
  items
    .filter((x) => x.published && x.answer)
    .slice()
    .sort((a, b) => String(b.answeredAt).localeCompare(String(a.answeredAt)))
    .slice(0, PUBLIC_LIMIT)
    .map(({ id, topic, q, nick, answer, answeredAt }) => ({ id, topic: topic || "", q, nick: nick || "匿名", answer, answeredAt }));

// 後台更新：沒回覆的不能公開；回覆內容變了才更新回覆時間
const applyUpdate = (item, body, now) => {
  const answer = body.answer === undefined ? item.answer : clean(body.answer, MAX_ANSWER);
  const wantPublic = body.published === undefined ? item.published : Boolean(body.published);
  const answerChanged = answer !== item.answer;
  return {
    ...item,
    answer,
    published: wantPublic && Boolean(answer),
    answeredAt: answer ? (answerChanged ? now : item.answeredAt || now) : null,
  };
};

// 只算真的收下的投信：打太短被退回的不扣次數
const createRateLimiter = (limit, windowMs) => {
  const buckets = new Map();
  const recent = (key, now) => (buckets.get(key) || []).filter((t) => now - t < windowMs);
  return {
    isLimited: (key, now) => recent(key, now).length >= limit,
    hit: (key, now) => buckets.set(key, [...recent(key, now), now]),
  };
};

const createMailbox = ({ filePath, readJsonFile, writeJsonAtomic, readJsonBody, sendJson, clientIp, getUser, limit = 3, windowMs = 10 * 60 * 1000 }) => {
  const limiter = createRateLimiter(limit, windowMs);
  const load = () => readJsonFile(filePath, []);
  const save = (items, res, onOk) =>
    writeJsonAtomic(filePath, items, (err) => (err ? sendJson(res, 500, { error: "寫入失敗" }) : onOk()));

  const submit = (req, res) => {
    const user = getUser(req);
    if (!user || !user.sub) return sendJson(res, 401, { error: "登入會員才能投稿", needLogin: true });
    const ip = clientIp(req);
    const key = "m:" + user.sub; // 以會員算次數，換 IP 也躲不掉
    if (limiter.isLimited(key, Date.now()) || limiter.isLimited(ip, Date.now())) {
      return sendJson(res, 429, { error: "投太快了，過幾分鐘再試" });
    }
    readJsonBody(req, res, (body) => {
      const v = validateSubmission(body);
      if (v.spam) {
        limiter.hit(key, Date.now());
        limiter.hit(ip, Date.now());
        return sendJson(res, 200, { ok: true }); // 機器人：假裝成功
      }
      if (!v.ok) return sendJson(res, 400, { error: v.error });
      limiter.hit(key, Date.now());
      limiter.hit(ip, Date.now());
      const items = load();
      if (items.length >= MAX_ITEMS) return sendJson(res, 503, { error: "信箱滿了，晚點再來" });
      const who = { ip, ua: req.headers && req.headers["user-agent"], user };
      save([...items, newEntry(v, new Date().toISOString(), who)], res, () => sendJson(res, 200, { ok: true }));
    });
  };

  // 前台路由，有處理就回 true
  const handlePublic = (req, res, pathname) => {
    if (pathname !== "/api/mailbox") return false;
    if (req.method === "GET") sendJson(res, 200, { items: publicView(load()) });
    else if (req.method === "POST") submit(req, res);
    else sendJson(res, 405, { error: "method not allowed" });
    return true;
  };

  // 後台路由（呼叫前已驗過 admin），有處理就回 true
  const handleAdmin = (req, res, pathname) => {
    if (req.method === "GET" && pathname === "/api/admin/mailbox") {
      const items = load().slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      sendJson(res, 200, { items });
      return true;
    }
    const m = pathname.match(/^\/api\/admin\/mailbox\/([a-f0-9]{12})$/);
    if (!m) return false;
    const items = load();
    const item = items.find((x) => x.id === m[1]);
    if (!item) {
      sendJson(res, 404, { error: "找不到這封" });
      return true;
    }
    if (req.method === "DELETE") {
      save(items.filter((x) => x.id !== item.id), res, () => sendJson(res, 200, { ok: true }));
      return true;
    }
    if (req.method === "PATCH") {
      readJsonBody(req, res, (body) => {
        const next = applyUpdate(item, body, new Date().toISOString());
        const fresh = load().map((x) => (x.id === item.id ? next : x));
        save(fresh, res, () => sendJson(res, 200, { item: next }));
      });
      return true;
    }
    sendJson(res, 405, { error: "method not allowed" });
    return true;
  };

  return { handlePublic, handleAdmin };
};

module.exports = { createMailbox, validateSubmission, publicView, applyUpdate, newEntry, createRateLimiter };
