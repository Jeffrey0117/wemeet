// 揪可樂信箱：寫一封信給揪可樂（可挑一個引導題），後台回覆並勾選公開，公開的才出現在首頁。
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

const newEntry = ({ q, nick, topic }, now, ip) => ({
  id: crypto.randomBytes(6).toString("hex"),
  topic: topic || "",
  q,
  nick,
  createdAt: now,
  ipHash: crypto.createHash("sha256").update(String(ip)).digest("hex").slice(0, 12),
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

const createMailbox = ({ filePath, readJsonFile, writeJsonAtomic, readJsonBody, sendJson, clientIp, limit = 3, windowMs = 10 * 60 * 1000 }) => {
  const limiter = createRateLimiter(limit, windowMs);
  const load = () => readJsonFile(filePath, []);
  const save = (items, res, onOk) =>
    writeJsonAtomic(filePath, items, (err) => (err ? sendJson(res, 500, { error: "寫入失敗" }) : onOk()));

  const submit = (req, res) => {
    const ip = clientIp(req);
    if (limiter.isLimited(ip, Date.now())) return sendJson(res, 429, { error: "投太快了，過幾分鐘再試" });
    readJsonBody(req, res, (body) => {
      const v = validateSubmission(body);
      if (v.spam) {
        limiter.hit(ip, Date.now());
        return sendJson(res, 200, { ok: true }); // 機器人：假裝成功
      }
      if (!v.ok) return sendJson(res, 400, { error: v.error });
      limiter.hit(ip, Date.now());
      const items = load();
      if (items.length >= MAX_ITEMS) return sendJson(res, 503, { error: "信箱滿了，晚點再來" });
      save([...items, newEntry(v, new Date().toISOString(), ip)], res, () => sendJson(res, 200, { ok: true }));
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
      sendJson(res, 200, { items: items.map(({ ipHash, ...rest }) => rest) });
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
