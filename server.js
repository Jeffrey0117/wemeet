// Chill Club 揪可樂 — 零依賴伺服器（cloudpipe PM2 進入點）
// 靜態檔在 public/；API：/api/events、/api/signup、/api/admin/*
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { fillPostHtml, sitemapXml } = require("./src/post-page");
const { cleanGift, withoutGift, giftNotices, createGiftRoutes } = require("./src/post-gift");
const { signupMessage, changeMessage, countFor, createTgNotifier } = require("./src/tg-notify");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const EVENTS_PATH = path.join(DATA_DIR, "events.json");
const SIGNUPS_PATH = path.join(DATA_DIR, "signups.json");
const MAX_BODY = 50 * 1024;

// 零依賴 .env loader（pm2 不會注入 env 檔）
const loadEnv = () => {
  const vars = {};
  for (const file of [".env", ".env.production"]) {
    try {
      const raw = fs.readFileSync(path.join(ROOT, file), "utf8");
      raw.split(/\r?\n/).forEach((line) => {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (m && !line.trim().startsWith("#")) vars[m[1]] = m[2].replace(/^["']|["']$/g, "");
      });
    } catch (err) {}
  }
  return vars;
};
const ENV = { ...loadEnv(), ...process.env };
const notifyTg = createTgNotifier({ token: ENV.TELEGRAM_BOT_TOKEN, chatId: ENV.TELEGRAM_CHAT_ID, base: ENV.TELEGRAM_PROXY || undefined });
const PORT = Number(ENV.PORT) || 4046;
const ADMIN_TOKEN = ENV.ADMIN_TOKEN || "";
const LMU_APP_ID = ENV.LETMEUSE_APP_ID || "";
// ⚠️ 這把 secret **只給 /api/letmeuse-webhook 做 HMAC 驗章**（LetMeUse 主動打
// 進來、共享密鑰簽的），不是驗使用者 token 用的 —— token 自 2026-10-28 起只收
// ES256，驗證只需要 JWKS 公鑰。別因為「ES256 之後不需要 app secret」就把它拿掉，
// 拿掉的話 webhook 會全部驗不過。
const LMU_SECRET = ENV.LETMEUSE_APP_SECRET || ""; // webhook HMAC 專用（見上）
const MEMBERS_PATH = path.join(DATA_DIR, "members.json");
const PEOPLE_PATH = path.join(DATA_DIR, "people.json"); // 人脈網註記（admin 私人筆記）
const POSTS_PATH = path.join(DATA_DIR, "posts.json");
const NOTICES_PATH = path.join(DATA_DIR, "notices.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain; charset=utf-8",
};

/* ---------- 基礎工具 ---------- */

const sendJson = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
};

const timingSafeEqual = (a, b) => {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

const bearerToken = (req) => {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : "";
};

const readJsonBody = (req, res, cb) => {
  let body = "";
  let tooLarge = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > MAX_BODY) {
      tooLarge = true;
      req.destroy();
    }
  });
  req.on("close", () => {
    if (tooLarge) sendJson(res, 413, { error: "body too large" });
  });
  req.on("end", () => {
    if (tooLarge) return;
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (err) {
      sendJson(res, 400, { error: "invalid JSON" });
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      sendJson(res, 400, { error: "body must be an object" });
      return;
    }
    cb(parsed);
  });
};

const readJsonFile = (target, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(target, "utf8"));
  } catch (err) {
    return fallback;
  }
};

const writeJsonAtomic = (target, obj, cb) => {
  const tmp = target + ".tmp";
  fs.mkdir(path.dirname(target), { recursive: true }, (mkErr) => {
    if (mkErr) return cb(mkErr);
    fs.writeFile(tmp, JSON.stringify(obj, null, 2), "utf8", (wErr) => {
      if (wErr) return cb(wErr);
      fs.rename(tmp, target, cb);
    });
  });
};

/* ---------- 種子資料（data/ 不進 git，首次啟動自動建立） ---------- */

const SEED_EVENTS = [
  {
    id: "eng-2026-08-22",
    type: "english",
    title: "英文口說小聚 #1",
    date: "2026-08-22",
    time: "15:00",
    location: "星巴克 文新昌平門市",
    capacity: 8,
    note: "不用很會講，敢開口就好。輕鬆話題、小組練習，全程零壓力。",
    status: "open",
  },
];

const ensureData = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(EVENTS_PATH)) fs.writeFileSync(EVENTS_PATH, JSON.stringify(SEED_EVENTS, null, 2), "utf8");
  if (!fs.existsSync(SIGNUPS_PATH)) fs.writeFileSync(SIGNUPS_PATH, "[]", "utf8");
  if (!fs.existsSync(MEMBERS_PATH)) fs.writeFileSync(MEMBERS_PATH, "{}", "utf8");
  if (!fs.existsSync(PEOPLE_PATH)) fs.writeFileSync(PEOPLE_PATH, "{}", "utf8");
  if (!fs.existsSync(NOTICES_PATH)) fs.writeFileSync(NOTICES_PATH, "[]", "utf8");
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
};

/* ---------- LetMeUse JWT 驗簽（只收 ES256 via JWKS） ---------- */
// 2026-11-08：原本這裡內聯了一份 JWKS 快取 + 驗章（約 78 行），已改用
// `jwks-verify-kit`。生態系原本有十份各自獨立的拷貝，每份踩到不同的一半坑；
// 這份當時中的是：
//   1. `if (!payload.exp || payload.exp * 1000 < Date.now())` —— 字串型 exp 兩
//      邊都躲過（`!"abc"` 是 false、`"abc" < now` 的 NaN 比較也是 false）→
//      **永不過期**。而 4h 的 exp 是這套設計唯一的撤銷機制（登出、停用帳號都
//      靠它）。
//   2. `if (LMU_APP_ID && ...)` —— 自己忘了設 LETMEUSE_APP_ID 就等於接受任何
//      LetMeUse app 的任何使用者（JWKS 只有一把金鑰、簽發所有 app 的 token，
//      所以 app claim 是唯一的租戶邊界）。
//   3. `fetch(JWKS_URL)` 沒有逾時 —— node 的 fetch 沒有預設逾時，對方接了連線
//      卻不回應會讓 promise 永不 settle → `jwksFetching` 旗標永遠卡住 → 快取
//      再也不更新、每個請求都 401 直到重啟，而且零診斷。
//   4. `if (m.size) { jwksKeys = m }` —— 格式正確的空回應不覆蓋快取，所以緊急
//      撤銷金鑰（私鑰外洩後把金鑰下架）永遠不生效。
//   5. 沒有 nbf 檢查、沒有簽章長度/字集檢查、kid 沒帶也往下走。
// ⚠️ 2026-10-28 資安:廢除 HS256（pokkit 事件：app secret 一洩就能自簽任意 sub
// 偽造任何用戶）。LetMeUse 早已全面 ES256，真實 token 走 JWKS 公鑰。
// 接線在 src/lmu.js（抽出去才測得到：這個檔案一 require 就會起 HTTP server）。
// appId 或網址缺一個就在啟動時 throw —— 刻意的，理由見那個檔案。
const { createLmu } = require("./src/lmu");

const LMU_BASE_URL = (ENV.LETMEUSE_BASE_URL || "").replace(/\/$/, "");
const lmuVerifier = createLmu({
  appId: LMU_APP_ID,
  jwksUrl: ENV.LETMEUSE_JWKS_URL || "",
  baseUrl: LMU_BASE_URL,
});
const { verifyLmuToken, lmuUser } = lmuVerifier;

/* ---------- 簡易 IP rate limit（POST /api/signup） ---------- */

const rateBuckets = new Map();
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

const rateLimited = (ip) => {
  const now = Date.now();
  const kept = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (kept.length >= RATE_LIMIT) {
    rateBuckets.set(ip, kept);
    return true;
  }
  rateBuckets.set(ip, [...kept, now]);
  return false;
};

const clientIp = (req) =>
  (req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "")
    .toString()
    .split(",")[0]
    .trim();

/* ---------- 報名附件照片（base64 上傳，僅後台可讀） ---------- */

const PHOTO_MAX = 6 * 1024 * 1024; // base64 請求上限（約 4MB 原圖）

const handleSignupPhoto = (req, res) => {
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    sendJson(res, 429, { error: "上傳太頻繁，休息一下再試" });
    return;
  }
  let body = "";
  let tooLarge = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > PHOTO_MAX) {
      tooLarge = true;
      req.destroy();
    }
  });
  req.on("close", () => {
    if (tooLarge) sendJson(res, 413, { error: "照片太大了，換一張或截圖書櫃就好" });
  });
  req.on("end", () => {
    if (tooLarge) return;
    try {
      const parsed = JSON.parse(body);
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(parsed.data || ""));
      if (!m) {
        sendJson(res, 400, { error: "照片格式不對，重選一次" });
        return;
      }
      const buf = Buffer.from(m[2], "base64");
      if (!buf.length || buf.length > 5 * 1024 * 1024) {
        sendJson(res, 400, { error: "照片太大了，換一張試試" });
        return;
      }
      const id = "sp_" + crypto.randomBytes(10).toString("hex") + "." + (m[1] === "png" ? "png" : m[1] === "webp" ? "webp" : "jpg");
      fs.writeFile(path.join(UPLOADS_DIR, id), buf, (err) => {
        if (err) sendJson(res, 500, { error: "存檔失敗，再試一次" });
        else sendJson(res, 200, { id });
      });
    } catch (err) {
      sendJson(res, 400, { error: "上傳資料解析失敗" });
    }
  });
};

/* ---------- 公開 API ---------- */

const countByEvent = (signups) =>
  signups.reduce((acc, s) => ({ ...acc, [s.eventId]: (acc[s.eventId] || 0) + 1 }), {});

// 過了活動當天就自動下架（date 格式不合法的照常顯示）
const isPast = (e) => {
  const end = new Date(String(e.date) + "T23:59:59");
  return !Number.isNaN(end.getTime()) && end < new Date();
};

// signupDeadline（"YYYY-MM-DDTHH:mm"，伺服器本地時間）過了就停止報名
const isDeadlinePassed = (e) => {
  if (!e.signupDeadline) return false;
  const t = new Date(String(e.signupDeadline));
  return !Number.isNaN(t.getTime()) && t < new Date();
};

// closeAtCap：正取數到 hardCap 就真的關門（對外顯示額滿、擋報名），不走默默候補
const isCapReached = (e, signups) =>
  !!(e.closeAtCap && e.hardCap && signups.filter((x) => x.eventId === e.id && !x.waitlisted).length >= e.hardCap);

const publicEvents = () => {
  const events = readJsonFile(EVENTS_PATH, []);
  const allSignups = readJsonFile(SIGNUPS_PATH, []);
  const counts = countByEvent(allSignups);
  return events
    .filter((e) => e.status !== "hidden")
    .map((raw) => {
      const e = isDeadlinePassed(raw)
        ? { ...raw, status: "closed", fullText: "已截止報名" }
        : isCapReached(raw, allSignups)
          ? { ...raw, status: "closed", fullText: raw.fullText || "已額滿" }
          : raw;
      // 地點一律不對外（場地會重複用，過往地址=洩漏未來場地；報名後才解鎖）
      // ended:true = 手動提前收進歷史（當天活動結束、不想等午夜自動下架）
      const past = isPast(e) || e.ended === true;
      const { location, mapUrl, prepay, waitNote, heatNote, heatFrom, ...pub } = e;
      const payFlag = e.prepay ? { prepay: true } : {};
      if (e.ratio) {
        // 抓比例的場次不洩漏名額與報名數（候補調節不可見）
        const { capacity, ...noCap } = pub;
        return { ...noCap, ...payFlag, past, hideCount: true };
      }
      // 場地預設公開；單場要低調再設 hideVenue: true
      const venue = e.hideVenue ? {} : { location: e.location || "", mapUrl: e.mapUrl || "" };
      if (e.fomo) {
        // 稀缺顯示：對外顯示剩餘 = max(3, fomo - 已報名)，最低卡在 3、永不顯示滿、永不擋報名
        // buyout: 滿了成行基準（capacity）後翻轉成「一起解鎖包場」敘事
        const signed = counts[e.id] || 0;
        const { capacity, fomo, buyout, hardCap, fomoFloor, ...noCap } = pub;
        if (e.buyout && signed >= (e.capacity || 8)) {
          return { ...noCap, ...venue, ...payFlag, past, buyoutMode: { signed, goal: e.buyout, reached: signed >= e.buyout } };
        }
        return { ...noCap, ...venue, ...payFlag, past, left: Math.max(e.fomoFloor || 3, fomo - signed) };
      }
      return { ...pub, ...venue, ...payFlag, past, signedUp: counts[e.id] || 0 };
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
};

const cleanStr = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

// poll 勾選是否有效：在選項清單內，或（allowOther 場）「其他：xxx」自填
const pollPickOk = (poll, p) =>
  (poll.options || []).includes(p) || !!(poll.allowOther && typeof p === "string" && p.startsWith("其他") && p.length > 3);

const handleSignup = (req, res) => {
  const ip = clientIp(req);
  const ua = cleanStr(req.headers["user-agent"], 200);
  if (rateLimited(ip)) {
    sendJson(res, 429, { error: "報名太頻繁了，休息一下再試" });
    return;
  }
  readJsonBody(req, res, (body) => {
    const name = cleanStr(body.name, 40);
    const contact = cleanStr(body.contact, 120);
    const phone = cleanStr(body.phone, 40);
    const job = cleanStr(body.job, 40);
    const city = cleanStr(body.city, 40);
    const whyPicks = Array.isArray(body.whyPicks) ? body.whyPicks.slice(0, 6).map((p) => cleanStr(p, 30)).filter(Boolean) : [];
    const answer = cleanStr(body.answer, 200);
    const answers = Array.isArray(body.answers) ? body.answers.slice(0, 5).map((v) => cleanStr(v, 200)) : [];
    const photoId = /^sp_[a-f0-9]{20}\.(jpg|png|webp)$/.test(String(body.photoId || "")) ? String(body.photoId) : "";
    const note = cleanStr(body.note, 300);
    const igHandle = cleanStr(body.igHandle, 60);
    const igFollowed = body.igFollowed === true;
    const gender = ["male", "female"].includes(body.gender) ? body.gender : "";
    const age = Number.isInteger(body.age) && body.age >= 12 && body.age <= 99 ? body.age : 0;
    const agreedPayment = body.agreedPayment === true;
    const agreedAttend = body.agreedAttend === true;
    const eventId = cleanStr(body.eventId, 60); // 空字串 = 先加入名單、開團通知
    const rawPicks = Array.isArray(body.picks) ? body.picks.slice(0, 8).map((p) => cleanStr(p, 40)).filter(Boolean) : [];
    if (!name || !contact) {
      sendJson(res, 400, { error: "暱稱和聯絡方式都要填喔" });
      return;
    }
    if (!age) {
      sendJson(res, 400, { error: "年紀要填喔（12–99）" });
      return;
    }
    if (!agreedPayment || !agreedAttend) {
      sendJson(res, 400, { error: "要先同意報名須知（費用與準時出席）才能報名喔" });
      return;
    }
    // 防灌單（持久層，補 in-memory rate limit 重啟就忘的洞）：
    // 同 IP 24 小時內對同一活動最多 3 筆、全站最多 8 筆
    const guardAll = readJsonFile(SIGNUPS_PATH, []);
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const mine = guardAll.filter((x) => x.ip && x.ip === ip && new Date(x.createdAt).getTime() > dayAgo);
    const evId0 = cleanStr(body.eventId, 60);
    if (mine.length >= 8 || (evId0 && mine.filter((x) => x.eventId === evId0).length >= 3)) {
      sendJson(res, 429, { error: "這個網路今天報名很多次了，先休息一下；有問題私訊 IG 小編" });
      return;
    }
    const events = readJsonFile(EVENTS_PATH, []);
    const memberSub = (lmuUser(req) || {}).sub || null;
    // 2026-12-01 起報名一定要是揪咖：報名資料同時變成揪咖名片，大家才找得到彼此
    if (!memberSub) {
      sendJson(res, 401, { error: "先成為揪咖（登入或註冊）才能報名", needLogin: true });
      return;
    }
    const eventPublicInfo = (e) =>
      e
        ? {
            title: e.title, date: e.date, time: e.time || "", location: e.location || "", mapUrl: e.mapUrl || "",
            ...(e.prepay && typeof e.prepay === "object" ? { prepay: e.prepay } : {}),
            ...(e.doneNote ? { doneNote: e.doneNote } : {}),
          }
        : null;

    let joinedEvent = null;
    let waitlisted = false;
    if (eventId) {
      const event = events.find((e) => e.id === eventId && e.status !== "hidden");
      if (!event) {
        sendJson(res, 404, { error: "找不到這個活動" });
        return;
      }
      if (event.status === "closed" || isDeadlinePassed(event)) {
        sendJson(res, 409, { error: "這場已經截止報名囉" });
        return;
      }
      // 重複報名：不新增資料，直接再給一次場地資訊（想再看地址的人不用重報）
      const norm = (v) => String(v || "").trim().toLowerCase();
      const dup = readJsonFile(SIGNUPS_PATH, []).find(
        (s) => s.eventId === eventId && ((memberSub && s.memberSub === memberSub) || norm(s.contact) === norm(contact))
      );
      if (dup) {
        sendJson(res, 200, { success: true, already: true, event: eventPublicInfo(event) });
        return;
      }
      // 額滿檢查放在去重之後：已報名的人重送仍拿得到場地資訊
      if (isCapReached(event, readJsonFile(SIGNUPS_PATH, []))) {
        sendJson(res, 409, { error: "這場已經額滿囉！下一場優先通知你" });
        return;
      }
      // 單選題場（時段投票、身分選擇…）：至少勾一個（只收活動定義過的選項；allowOther 加收「其他：自填」）
      if (event.poll && !rawPicks.some((p) => pollPickOk(event.poll, p))) {
        sendJson(res, 400, { error: "「" + (event.poll.question || "單選題") + "」勾一下才能報名喔" });
        return;
      }
      // 報名前置任務（如：去 Threads 貼文留言）：必須勾確認
      if (event.preTask && body.preTaskDone !== true) {
        sendJson(res, 400, { error: "先完成任務再勾確認，報名才算數喔" });
        return;
      }
      // 這場指定用 LINE 聯繫：LINE ID 必填（電話不能替代）
      if (event.lineRequired && !contact) {
        sendJson(res, 400, { error: "這場用 LINE 聯繫，LINE ID 要填喔" });
        return;
      }
      // 場次自訂問答（單題 ask 或多題 asks）
      if (event.ask && event.ask.required && !answer) {
        sendJson(res, 400, { error: (event.ask.label || "問題") + "要填一下喔" });
        return;
      }
      if (Array.isArray(event.asks)) {
        for (let qi = 0; qi < event.asks.length; qi++) {
          const q = event.asks[qi];
          if (!q) continue;
          const a = (answers[qi] || "").trim();
          if (q.required && !a) {
            sendJson(res, 400, { error: (q.label || "問題") + "要填一下喔" });
            return;
          }
          // minLen：防敷衍，字數不到不收
          if (q.minLen && a && a.length < q.minLen) {
            sendJson(res, 400, { error: (q.label || "問題") + `至少要 ${q.minLen} 個字，認真填喔` });
            return;
          }
        }
      }
      // 場次照片（如：書櫃照）
      if (event.photoAsk && event.photoAsk.required && (!photoId || !fs.existsSync(path.join(UPLOADS_DIR, photoId)))) {
        sendJson(res, 400, { error: "照片要上傳喔，拍一張就好" });
        return;
      }
      const all = readJsonFile(SIGNUPS_PATH, []);
      // hardCap = 真上限（包場天花板）：到頂默默進候補，對外永不顯示滿
      if (event.hardCap && all.filter((x) => x.eventId === eventId && !x.waitlisted).length >= event.hardCap) {
        waitlisted = true;
      }
      if (event.ratio) {
        if (!gender) {
          sendJson(res, 400, { error: "這場會平衡參加組成，請選一下性別" });
          return;
        }
        // 性別額度：預設 capacity 對半，可用 quotaM/quotaF 各自覆蓋（如 1 男 2 女）；超額默默進候補
        const half = Math.floor((event.capacity || 20) / 2);
        const quota = gender === "male" ? (Number.isInteger(event.quotaM) ? event.quotaM : half) : (Number.isInteger(event.quotaF) ? event.quotaF : half);
        const genderCount = all.filter((x) => x.eventId === eventId && x.gender === gender && !x.waitlisted).length;
        if (genderCount >= quota) waitlisted = true;
      } else if (!event.fomo && !event.hardCap) {
        const count = all.filter((x) => x.eventId === eventId).length;
        if (event.capacity && count >= event.capacity) {
          sendJson(res, 409, { error: "這場滿了！可以先留資料，下一場優先通知你" });
          return;
        }
      }
      joinedEvent = event;
    } else {
      // 「先加入名單」也要防重複（同聯絡方式已在名單就不再新增）
      const norm = (v) => String(v || "").trim().toLowerCase();
      const dup = readJsonFile(SIGNUPS_PATH, []).find(
        (x) => !x.eventId && ((memberSub && x.memberSub === memberSub) || norm(x.contact) === norm(contact))
      );
      if (dup) {
        sendJson(res, 200, { success: true, already: true, event: null });
        return;
      }
    }
    const signups = readJsonFile(SIGNUPS_PATH, []);
    const entry = {
      id: crypto.randomBytes(8).toString("hex"),
      eventId: eventId || null,
      name,
      contact,
      phone,
      job,
      city,
      whyPicks,
      note,
      igHandle,
      igFollowed,
      gender,
      age,
      waitlisted,
      picks: joinedEvent && joinedEvent.poll ? rawPicks.filter((p) => pollPickOk(joinedEvent.poll, p)) : [],
      preTaskDone: joinedEvent && joinedEvent.preTask ? body.preTaskDone === true : undefined,
      answer: answer || undefined,
      answers: joinedEvent && Array.isArray(joinedEvent.asks) && answers.some(Boolean) ? answers : undefined,
      photoId: photoId || undefined,
      agreedPayment,
      agreedAttend,
      paid: false,
      memberSub,
      ip,
      ua,
      createdAt: new Date().toISOString(),
    };
    writeJsonAtomic(SIGNUPS_PATH, [...signups, entry], (err) => {
      if (err) {
        sendJson(res, 500, { error: "寫入失敗，再試一次" });
        return;
      }
      // 有人報名 → Telegram 通知揪編（目前幾人、候補幾人）
      if (joinedEvent) {
        const mine = [...signups, entry].filter((x) => x.eventId === entry.eventId);
        const waitlist = mine.filter((x) => x.waitlisted).length;
        notifyTg(signupMessage(joinedEvent, entry, { count: mine.length - waitlist, waitlist }));
      }
      // 登入狀態報名 → 回填會員缺的聯絡方式/IG（下次就能秒報名）
      // 報名資料順手補進揪咖檔案（名片用：暱稱、職業、地區、IG；聯絡方式和年齡只給辦活動用）
      if (entry.memberSub) {
        const members = readJsonFile(MEMBERS_PATH, {});
        const m = members[entry.memberSub] || { sub: entry.memberSub, createdAt: new Date().toISOString() };
        const patched = withSlug(members, {
          ...m,
          nickname: m.nickname || name,
          contact: m.contact || contact,
          igHandle: m.igHandle || igHandle,
          age: m.age || age,
          job: job || m.job || "",
          city: city || m.city || "",
          avatar: m.avatar || cleanAvatarUrl(body.avatar),
          updatedAt: new Date().toISOString(),
        });
        writeJsonAtomic(MEMBERS_PATH, { ...members, [entry.memberSub]: patched }, () => {});
      }
      // 報名成功即揭露該場地點與導航連結（完成畫面用）；候補用軟文案、不給地點
      // heatFrom/heatNote：正取人數到門檻後，完成頁附一行軟提醒（可能分流、名額已保留）
      const heatNote =
        !waitlisted && joinedEvent && joinedEvent.heatNote && joinedEvent.heatFrom
          ? (readJsonFile(SIGNUPS_PATH, []).filter((x) => x.eventId === joinedEvent.id && !x.waitlisted).length >= joinedEvent.heatFrom
              ? joinedEvent.heatNote
              : undefined)
          : undefined;
      sendJson(res, 200, {
        success: true,
        waitlisted,
        waitNote: (waitlisted && joinedEvent && joinedEvent.waitNote) || undefined,
        heatNote,
        event: waitlisted ? null : eventPublicInfo(joinedEvent),
      });
    });
  });
};

/* ---------- 破冰話題卡（代理 reelscript 公開 API，同機直連） ---------- */

const REELSCRIPT_API = (ENV.REELSCRIPT_API || "").replace(/\/$/, "");
const REELSCRIPT_PUBLIC_URL = (ENV.REELSCRIPT_PUBLIC_URL || "").replace(/\/$/, "");

const handleIcebreaker = async (res) => {
  if (!REELSCRIPT_API) {
    sendJson(res, 503, { error: "not configured" });
    return;
  }
  try {
    const grab = (p) => fetch(REELSCRIPT_API + p).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [snippet, quotes, vocabulary] = await Promise.all([
      grab("/api/public/snippet/random"),
      grab("/api/public/quotes?limit=5"),
      grab("/api/public/vocabulary?limit=8"),
    ]);
    sendJson(res, 200, { base: REELSCRIPT_PUBLIC_URL, snippet, quotes, vocabulary });
  } catch (err) {
    sendJson(res, 502, { error: "upstream error" });
  }
};

/* ---------- 跟片學英文（reelscript 音檔+逐字稿） ---------- */

const handleReelplay = async (res) => {
  if (!REELSCRIPT_API) {
    sendJson(res, 503, { error: "not configured" });
    return;
  }
  try {
    const snippet = await fetch(REELSCRIPT_API + "/api/public/snippet/random").then((r) => (r.ok ? r.json() : null));
    if (!snippet || !snippet.videoId) {
      sendJson(res, 502, { error: "no snippet" });
      return;
    }
    const audio = await fetch(REELSCRIPT_API + "/api/public/videos/" + snippet.videoId + "/audio").then((r) =>
      r.ok ? r.json() : null
    );
    if (!audio || !audio.audioUrl) {
      sendJson(res, 502, { error: "no audio" });
      return;
    }
    sendJson(res, 200, {
      base: REELSCRIPT_PUBLIC_URL,
      videoId: audio.videoId,
      title: audio.title || snippet.videoTitle || "",
      channel: audio.channel || "",
      duration: audio.duration || 0,
      audioUrl: REELSCRIPT_PUBLIC_URL + audio.audioUrl,
      videoUrl: audio.videoUrl ? REELSCRIPT_PUBLIC_URL + audio.videoUrl : "",
      thumbnail: audio.thumbnail ? REELSCRIPT_PUBLIC_URL + audio.thumbnail : "",
      segments: (audio.segments || []).slice(0, 40),
    });
  } catch (err) {
    sendJson(res, 502, { error: "upstream error" });
  }
};

/* ---------- 公開成長數據 /api/pulse ---------- */

let pulseViewsCache = { value: null, at: 0 };

const handlePulse = async (res) => {
  const events = readJsonFile(EVENTS_PATH, []);
  const signups = readJsonFile(SIGNUPS_PATH, []);
  const eventsHeld = events.filter((e) => isPast(e) || e.ended === true).length;
  const attendees = signups.filter((x) => x.eventId).length;

  // 累積報名人次曲線（依報名時間）
  const byDay = {};
  signups
    .filter((x) => x.eventId)
    .forEach((x) => {
      const d = String(x.createdAt || "").slice(0, 10);
      if (d) byDay[d] = (byDay[d] || 0) + 1;
    });
  let cum = 0;
  const series = Object.keys(byDay)
    .sort()
    .map((d) => {
      cum += byDay[d];
      return { date: d, total: cum };
    });

  // AdMan 總瀏覽（快取 10 分鐘；拿不到就不給，前端自動隱藏）
  let views = pulseViewsCache.value;
  if (Date.now() - pulseViewsCache.at > 10 * 60 * 1000) {
    const admanApi = (ENV.ADMAN_API || "").replace(/[/]$/, "");
    if (admanApi && ENV.ADMAN_TOKEN && ENV.ADMAN_SITE) {
      try {
        const d = await fetch(`${admanApi}/api/stats?siteKey=${ENV.ADMAN_SITE}&days=365`, {
          headers: { Authorization: "Bearer " + ENV.ADMAN_TOKEN },
        }).then((r) => (r.ok ? r.json() : null));
        if (d) views = d.views || 0;
      } catch (err) {}
    }
    pulseViewsCache = { value: views, at: Date.now() };
  }

  const threads = readJsonFile(path.join(DATA_DIR, "threads.json"), null);
  sendJson(res, 200, { eventsHeld, attendees, views, threadsViews: threads ? threads.views : null, series });
};

/* ---------- 會員 API（LetMeUse 登入） ---------- */

const QUICKKY_URL_RE = /^https:\/\/quickky\.(isnowfriend\.com|pipee\.tw)\/\S*$/;

// showOnWall 原樣傳回（undefined = 從未表態，前端拿來決定預設勾選）
const memberPublic = ({ sub, email, name, nickname, contact, igHandle, quickkyUrl, bio, showOnWall, quickkyAvatar, availability, age, slug, job, city, avatar, cardPublic, cardShowIg, links, works, offer, seek, classrooUrl, lineId }) => ({
  links: links || [], works: works || [], offer: offer || "", seek: seek || "", classrooUrl: classrooUrl || "", lineId: lineId || "",
  sub, email, name, nickname, contact, igHandle, quickkyUrl, bio, showOnWall, quickkyAvatar, availability: availability || {}, age: age || 0,
  slug: slug || "", job: job || "", city: city || "", avatar: avatar || "", cardPublic: cardPublic !== false, cardShowIg: cardShowIg !== false,
});

// 揪咖第一次進來就幫他取名片網址（/@名字），之後可在揪咖中心改
const withSlug = (members, m) => (m.slug ? m : { ...m, slug: kaka.pickSlug(members, m), cardPublic: m.cardPublic !== false });
const cleanAvatarUrl = (v) => {
  const url = cleanStr(v, 300);
  return /^https:\/\/[^\s"'<>]+$/.test(url) ? url : "";
};

// 從卡片連結去 quickky 撈公開頭貼與自介（撈不到就算了，不擋存檔）
const fetchQuickkyProfile = async (quickkyUrl) => {
  try {
    const u = new URL(quickkyUrl);
    const slug = u.pathname.split("/").filter(Boolean)[0];
    if (!slug || slug === "c") return { avatarUrl: "", bio: "" };
    const res = await fetch(u.origin + "/api/public/profiles/" + encodeURIComponent(slug));
    if (!res.ok) return { avatarUrl: "", bio: "" };
    const data = (await res.json()).data || {};
    return { avatarUrl: cleanStr(data.avatarUrl, 300), bio: cleanStr(data.bio, 300) };
  } catch (err) {
    return { avatarUrl: "", bio: "" };
  }
};

const handleMe = (req, res) => {
  const payload = lmuUser(req);
  if (!payload) {
    sendJson(res, 401, { error: "unauthorized" });
    return;
  }
  const members = readJsonFile(MEMBERS_PATH, {});
  const existing = members[payload.sub];

  if (req.method === "GET") {
    if (existing && existing.slug) {
      sendJson(res, 200, { member: memberPublic(existing) });
      return;
    }
    if (existing) {
      const slugged = withSlug(members, existing);
      writeJsonAtomic(MEMBERS_PATH, { ...members, [payload.sub]: slugged }, () => {});
      sendJson(res, 200, { member: memberPublic(slugged) });
      return;
    }
    const fresh = {
      sub: payload.sub,
      email: cleanStr(payload.email, 120),
      name: cleanStr(payload.name, 60),
      nickname: cleanStr(payload.name, 40),
      contact: "",
      igHandle: "",
      quickkyUrl: "",
      bio: "",
      createdAt: new Date().toISOString(),
    };
    const freshSlugged = withSlug(members, fresh);
    writeJsonAtomic(MEMBERS_PATH, { ...members, [payload.sub]: freshSlugged }, (err) => {
      if (err) sendJson(res, 500, { error: "write failed" });
      else sendJson(res, 200, { member: memberPublic(freshSlugged) });
    });
    return;
  }

  if (req.method === "PUT") {
    readJsonBody(req, res, (body) => {
      // 空檔月曆：{ "YYYY-MM-DD": "day"|"night"|"both" }，只留未來 90 天內
      const availability = {};
      if (body.availability && typeof body.availability === "object" && !Array.isArray(body.availability)) {
        const todayIso = new Date().toISOString().slice(0, 10);
        const maxIso = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
        for (const [k, v] of Object.entries(body.availability).slice(0, 120)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k >= todayIso && k <= maxIso && ["day", "night", "both"].includes(v)) {
            availability[k] = v;
          }
        }
      }
      let quickkyUrl = cleanStr(body.quickkyUrl, 200).replace(/\s+/g, "");
      if (quickkyUrl && !/^https?:\/\//i.test(quickkyUrl)) quickkyUrl = "https://" + quickkyUrl;
      quickkyUrl = quickkyUrl.replace(/^http:\/\//i, "https://");
      if (quickkyUrl && !QUICKKY_URL_RE.test(quickkyUrl)) {
        sendJson(res, 400, { error: "Quickky 連結格式不對，貼你卡片頁的網址（quickky.isnowfriend.com 開頭）" });
        return;
      }
      const base = existing || { sub: payload.sub, createdAt: new Date().toISOString() };
      // 名片網址：有帶才改；格式不對或被別人用了就擋下來說清楚
      let slug = base.slug || "";
      if (typeof body.slug === "string" && body.slug.trim()) {
        const wanted = kaka.cleanSlug(body.slug);
        if (!kaka.isValidSlug(wanted)) {
          sendJson(res, 400, { error: "名片網址用英文小寫、數字、- 或 _，2 到 30 個字" });
          return;
        }
        if (!kaka.slugAvailable(members, wanted, payload.sub)) {
          sendJson(res, 409, { error: "這個名片網址有人用了，換一個" });
          return;
        }
        slug = wanted;
      }
      (async () => {
        const qk = quickkyUrl ? await fetchQuickkyProfile(quickkyUrl) : { avatarUrl: "", bio: "" };
        const quickkyAvatar = qk.avatarUrl;
        const quickkyBio = qk.bio;
        const next = {
          ...base,
          email: cleanStr(payload.email, 120),
          name: cleanStr(payload.name, 60),
          nickname: cleanStr(body.nickname, 40) || cleanStr(payload.name, 40),
          contact: cleanStr(body.contact, 120),
          age: Number.isInteger(body.age) && body.age >= 12 && body.age <= 99 ? body.age : base.age || 0,
          igHandle: cleanStr(body.igHandle, 60),
          quickkyUrl,
          quickkyAvatar,
          quickkyBio,
          bio: cleanStr(body.bio, 300),
          showOnWall: body.showOnWall === true && !!quickkyUrl,
          availability,
          slug,
          job: "job" in body ? cleanStr(body.job, 40) : base.job || "",
          city: "city" in body ? cleanStr(body.city, 40) : base.city || "",
          avatar: "avatar" in body ? cleanAvatarUrl(body.avatar) : base.avatar || "",
          cardPublic: "cardPublic" in body ? body.cardPublic !== false : base.cardPublic !== false,
          cardShowIg: "cardShowIg" in body ? body.cardShowIg !== false : base.cardShowIg !== false,
          links: "links" in body ? kaka.cleanLinks(body.links) : base.links || [],
          works: "works" in body ? kaka.cleanWorks(body.works) : base.works || [],
          offer: "offer" in body ? kaka.cleanLine(body.offer) : base.offer || "",
          seek: "seek" in body ? kaka.cleanLine(body.seek) : base.seek || "",
          classrooUrl: "classrooUrl" in body ? kaka.cleanUrl(body.classrooUrl) : base.classrooUrl || "",
          lineId: "lineId" in body ? kakaLinks.cleanLineId(body.lineId) : base.lineId || "",
          updatedAt: new Date().toISOString(),
        };
        // 撈頭貼期間名冊可能被別的請求改過，重讀避免蓋掉
        const fresh = readJsonFile(MEMBERS_PATH, {});
        const nextSlugged = withSlug(fresh, next);
        writeJsonAtomic(MEMBERS_PATH, { ...fresh, [payload.sub]: nextSlugged }, (err) => {
          if (err) {
            sendJson(res, 500, { error: "write failed" });
            return;
          }
          // 認親：把同聯絡方式（LINE/電話）的訪客報名掛進這個帳號，入會即看到參加史
          if (next.contact) {
            const norm = (v) => String(v || "").trim().toLowerCase();
            const rows = readJsonFile(SIGNUPS_PATH, []);
            let changed = false;
            const adopted = rows.map((x) => {
              if (!x.memberSub && (norm(x.contact) === norm(next.contact) || (x.phone && norm(x.phone) === norm(next.contact)))) {
                changed = true;
                return { ...x, memberSub: payload.sub };
              }
              return x;
            });
            if (changed) writeJsonAtomic(SIGNUPS_PATH, adopted, () => {});
          }
          sendJson(res, 200, { member: memberPublic(nextSlugged) });
        });
      })();
    });
    return;
  }

  sendJson(res, 405, { error: "method not allowed" });
};

/* ---------- LetMeUse webhook（HMAC-SHA256 用 app secret 驗） ---------- */

const handleLmuWebhook = (req, res) => {
  let body = "";
  let tooLarge = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > MAX_BODY) {
      tooLarge = true;
      req.destroy();
    }
  });
  req.on("end", () => {
    if (tooLarge) return;
    if (!LMU_SECRET) {
      sendJson(res, 503, { error: "not configured" });
      return;
    }
    const signature = req.headers["x-letmeuse-signature"] || "";
    const expected = crypto.createHmac("sha256", LMU_SECRET).update(body).digest("hex");
    if (!signature || !timingSafeEqual(signature, expected)) {
      sendJson(res, 401, { error: "invalid signature" });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (err) {
      sendJson(res, 400, { error: "invalid JSON" });
      return;
    }
    const sub = parsed.payload && parsed.payload.id;
    const members = readJsonFile(MEMBERS_PATH, {});
    if (sub && members[sub]) {
      if (parsed.event === "user.deleted") {
        const { [sub]: removed, ...rest } = members;
        writeJsonAtomic(MEMBERS_PATH, rest, () => {});
      } else if (parsed.event === "user.updated") {
        const next = {
          ...members[sub],
          email: cleanStr(parsed.payload.email, 120) || members[sub].email,
          name: cleanStr(parsed.payload.name, 60) || members[sub].name,
        };
        writeJsonAtomic(MEMBERS_PATH, { ...members, [sub]: next }, () => {});
      }
    }
    sendJson(res, 200, { received: true });
  });
};

/* ---------- Admin API（Bearer ADMIN_TOKEN） ---------- */

const adminFails = new Map(); // ip -> [timestamps]，防 token 暴力嘗試
const ADMIN_FAIL_LIMIT = 10;
const ADMIN_FAIL_WINDOW = 10 * 60 * 1000;

const requireAdmin = (req, res) => {
  if (!ADMIN_TOKEN) {
    sendJson(res, 503, { error: "ADMIN_TOKEN not configured" });
    return false;
  }
  const ip = clientIp(req);
  const now = Date.now();
  const fails = (adminFails.get(ip) || []).filter((t) => now - t < ADMIN_FAIL_WINDOW);
  if (fails.length >= ADMIN_FAIL_LIMIT) {
    adminFails.set(ip, fails);
    sendJson(res, 429, { error: "too many attempts" });
    return false;
  }
  const token = bearerToken(req);
  if (!token || !timingSafeEqual(token, ADMIN_TOKEN)) {
    adminFails.set(ip, [...fails, now]);
    sendJson(res, 401, { error: "unauthorized" });
    return false;
  }
  if (fails.length) adminFails.delete(ip);
  return true;
};

/* ---------- 部落格 ---------- */

const publicPosts = () =>
  readJsonFile(POSTS_PATH, [])
    .filter((p) => p.published)
    .map(({ md, giftMd, ...meta }) => meta)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

// /blog/{slug}：文章頁 — 注入專屬 OG 與文章資料
// 「關於我」用同一個文章頁：網址代號 about 那篇，草稿也照樣顯示（草稿＝不進部落格列表）
const ABOUT_SLUG = "about";
const sendPostHtml = (req, res, slug) => {
  const posts = readJsonFile(POSTS_PATH, []);
  const post = posts.find((p) => p.slug === slug && (p.published || slug === ABOUT_SLUG));
  const file = path.join(PUBLIC_DIR, "post.html");
  if (!post || !fs.existsSync(file)) {
    res.writeHead(302, { Location: "/blog" });
    res.end();
    return;
  }
  let html = fs.readFileSync(file, "utf8").replace(/__BUILD__/g, BUILD_ID);
  const desc = String(post.excerpt || post.md || "").replace(/\s+/g, " ").slice(0, 150);
  const img = post.cover
    ? (post.cover.startsWith("http") ? post.cover : "https://wemeet.pipee.tw" + post.cover)
    : "https://wemeet.pipee.tw/og.png";
  const pageUrl = post.slug === ABOUT_SLUG ? "https://wemeet.pipee.tw/about" : "https://wemeet.pipee.tw/blog/" + encodeURIComponent(post.slug);
  html = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(post.title)}｜Chill Club 揪可樂</title>`)
    .replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${escHtml(desc)}"`)
    .replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${escHtml(post.title)}"`)
    .replace(/<meta property="og:description" content="[^"]*"/, () => `<meta property="og:description" content="${escHtml(desc)}"`)
    .replace(/<meta property="og:image" content="[^"]*"/, () => `<meta property="og:image" content="${escHtml(img)}"`)
    .replace(/<meta property="og:url" content="[^"]*"/, () => `<meta property="og:url" content="${escHtml(pageUrl)}"`)
    .replace("window.__POST__ = null", () => "window.__POST__ = " + JSON.stringify(withoutGift(post)).replace(/</g, "\\u003c"));
  // [[最新文章]]：最近 6 篇（不含自己、不含關於我）
  const latest = posts
    .filter((p) => p.published && p.slug !== slug && p.slug !== ABOUT_SLUG)
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))
    .slice(0, 6);
  html = fillPostHtml(html, post, { pageUrl, desc, latest });
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};

const sendSitemap = (res) => {
  res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
  res.end(sitemapXml(publicPosts()));
};

const { salonView } = require("./src/salon");
const kaka = require("./src/kaka");
const { createKakaRoutes } = require("./src/kaka-routes");
const kakaLinks = require("./src/kaka-links");
const KAKA_LINKS_PATH = path.join(DATA_DIR, "kaka-links.json");
const kakaRoutes = createKakaRoutes({
  readMembers: () => readJsonFile(MEMBERS_PATH, {}),
  readSignups: () => readJsonFile(SIGNUPS_PATH, []),
  readEvents: () => readJsonFile(EVENTS_PATH, []),
  sendJson,
  publicDir: PUBLIC_DIR,
  buildId: () => BUILD_ID,
  uploadsDir: UPLOADS_DIR,
  lmuUser: (req) => lmuUser(req),
  rateLimited: (req) => rateLimited(clientIp(req)),
  readLinks: () => readJsonFile(KAKA_LINKS_PATH, []),
  writeLinks: (next, cb) => writeJsonAtomic(KAKA_LINKS_PATH, next, cb),
});

// 現場照片牆（src/live-photos.js）：/e/{id}/snap 傳照片、/e/{id}/wall 投影＋一鍵發 Threads（經 PooPi）
const { createLivePhotos } = require("./src/live-photos");
const livePhotos = createLivePhotos({
  dataPath: path.join(DATA_DIR, "live-photos.json"),
  uploadsDir: UPLOADS_DIR,
  publicDir: PUBLIC_DIR,
  secret: ADMIN_TOKEN,
  readEvents: () => readJsonFile(EVENTS_PATH, []),
  sendJson,
  sendFile: (res, file, longCache) => sendFile(res, file, longCache),
  requireAdmin: (req, res) => requireAdmin(req, res),
  clientIp,
  trypost: { url: ENV.TRYPOST_URL || "", key: ENV.TRYPOST_API_KEY || "", account: ENV.TRYPOST_ACCOUNT || "" },
});

// 文章用的圖（src/post-images.js）：後台寫文章貼上的圖，POST /api/admin/post-image、GET /blog-img/bi_*
const { createPostImages } = require("./src/post-images");
const postImages = createPostImages({
  uploadsDir: UPLOADS_DIR,
  sendJson,
  sendFile: (res, file, longCache) => sendFile(res, file, longCache),
  requireAdmin: (req, res) => requireAdmin(req, res),
});

// 1 元紅茶福利頁（src/tea.js）：/tea
const { createTeaRoutes } = require("./src/tea");
const TEA_CFG_PATH = path.join(DATA_DIR, "tea.json");
const TEA_CLAIMS_PATH = path.join(DATA_DIR, "tea-claims.json");
const teaRoutes = createTeaRoutes({
  readCfg: () => readJsonFile(TEA_CFG_PATH, { active: false }),
  readClaims: () => readJsonFile(TEA_CLAIMS_PATH, []),
  writeClaims: (next, cb) => writeJsonAtomic(TEA_CLAIMS_PATH, next, cb),
  sendJson,
  readJsonBody,
  requireAdmin: (req, res) => requireAdmin(req, res),
  rateLimited: (req) => rateLimited(clientIp(req)),
  notify: (text) => notifyTg(text),
});

// 人氣統計（src/hits.js）
const { addHit, countsOf } = require("./src/hits");
const HITS_PATH = path.join(DATA_DIR, "hits.json");
const hitSeen = new Map();

// 關於我：網址放 .env 的 ABOUT_QUICKKY_URL（例：Quickky 個人頁網址）
const { createAbout } = require("./src/about");
const aboutPage = createAbout({ quickkyUrl: ENV.ABOUT_QUICKKY_URL || "" });

// 文章的「會員免費領」＋會員信箱（邏輯在 src/post-gift.js）
const GIFT_CLAIMS_PATH = path.join(DATA_DIR, "gift-claims.json");
const readGiftClaims = () => readJsonFile(GIFT_CLAIMS_PATH, []);
const postGift = createGiftRoutes({
  readPosts: () => readJsonFile(POSTS_PATH, []),
  readClaims: readGiftClaims,
  writeClaims: (next, cb) => writeJsonAtomic(GIFT_CLAIMS_PATH, next, cb),
  getUser: lmuUser,
  sendJson,
  // 檔案放 data/gift-files/{slug}.pdf（data/ 不公開、不進 git）
  giftFile: (slug) => {
    const file = path.join(DATA_DIR, "gift-files", slug + ".pdf");
    return fs.existsSync(file) ? file : null;
  },
  sendDownload: (res, file, name) => {
    const fname = encodeURIComponent(String(name || "揪可樂").replace(/[\\/:*?"<>|]/g, "") + ".pdf");
    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="gift.pdf"; filename*=UTF-8''${fname}`,
      "Cache-Control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  },
});

/* ---------- 揪可樂信箱（邏輯在 src/mailbox.js） ---------- */

const { createMailbox } = require("./src/mailbox");
const mailbox = createMailbox({
  filePath: path.join(DATA_DIR, "mailbox.json"),
  readJsonFile,
  writeJsonAtomic,
  readJsonBody,
  sendJson,
  clientIp,
  getUser: lmuUser,
});

const handleAdmin = (req, res, pathname) => {
  if (!requireAdmin(req, res)) return;
  if (mailbox.handleAdmin(req, res, pathname)) return;

  // 文章管理
  if (req.method === "GET" && pathname === "/api/admin/posts") {
    sendJson(res, 200, { posts: readJsonFile(POSTS_PATH, []) });
    return true;
  }
  if (req.method === "PUT" && pathname === "/api/admin/posts") {
    readJsonBody(req, res, (body) => {
      const p = body.post;
      if (!p || typeof p !== "object") {
        sendJson(res, 400, { error: "缺 post" });
        return;
      }
      const title = cleanStr(p.title, 120);
      const slug = cleanStr(p.slug, 80).toLowerCase();
      if (!title) {
        sendJson(res, 400, { error: "標題不可為空" });
        return;
      }
      if (!/^[a-z0-9-]{1,80}$/.test(slug)) {
        sendJson(res, 400, { error: "slug 只能用小寫英文、數字、連字號" });
        return;
      }
      const posts = readJsonFile(POSTS_PATH, []);
      const id = cleanStr(p.id, 40) || "post_" + crypto.randomBytes(6).toString("hex");
      if (posts.some((x) => x.slug === slug && x.id !== id)) {
        sendJson(res, 400, { error: "slug 已被別篇使用" });
        return;
      }
      const existing = posts.find((x) => x.id === id);
      const next = {
        id,
        slug,
        title,
        category: cleanStr(p.category, 30),
        cover: cleanStr(p.cover, 300),
        excerpt: cleanStr(p.excerpt, 300),
        md: String(p.md == null ? "" : p.md).slice(0, 60000),
        ...cleanGift(p),
        published: p.published === true,
        createdAt: (existing && existing.createdAt) || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const merged = existing ? posts.map((x) => (x.id === id ? next : x)) : [...posts, next];
      writeJsonAtomic(POSTS_PATH, merged, (err) => {
        if (err) sendJson(res, 500, { error: "寫入失敗" });
        else sendJson(res, 200, { success: true, post: next });
      });
    });
    return true;
  }
  const mPost = pathname.match(/^\/api\/admin\/posts\/(post_[a-f0-9]{12})$/);
  if (req.method === "DELETE" && mPost) {
    const posts = readJsonFile(POSTS_PATH, []);
    if (!posts.some((x) => x.id === mPost[1])) {
      sendJson(res, 404, { error: "找不到這篇" });
      return true;
    }
    writeJsonAtomic(POSTS_PATH, posts.filter((x) => x.id !== mPost[1]), (err) => {
      if (err) sendJson(res, 500, { error: "寫入失敗" });
      else sendJson(res, 200, { success: true });
    });
    return true;
  }

  // 人脈網註記：personKey（歸戶鍵，前端算）→ 自由筆記；空筆記即刪除
  if (req.method === "GET" && pathname === "/api/admin/people") {
    sendJson(res, 200, { people: readJsonFile(PEOPLE_PATH, {}) });
    return;
  }
  const mPerson = pathname.match(/^\/api\/admin\/people\/(.{1,160})$/);
  if (req.method === "PUT" && mPerson) {
    readJsonBody(req, res, (body) => {
      const key = decodeURIComponent(mPerson[1]).slice(0, 120);
      const people = readJsonFile(PEOPLE_PATH, {});
      const note = cleanStr(body.note, 2000);
      const next = { ...people, [key]: { note, updatedAt: new Date().toISOString() } };
      if (!note) delete next[key];
      writeJsonAtomic(PEOPLE_PATH, next, (err) => {
        if (err) sendJson(res, 500, { error: "寫入失敗" });
        else sendJson(res, 200, { success: true });
      });
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/admin/overview") {
    sendJson(res, 200, {
      events: readJsonFile(EVENTS_PATH, []),
      signups: readJsonFile(SIGNUPS_PATH, []),
    });
    return;
  }

  // 整份覆蓋活動清單（後台編輯用）；新增的開放場次自動發站內通知
  if (req.method === "PUT" && pathname === "/api/admin/events") {
    readJsonBody(req, res, (body) => {
      if (!Array.isArray(body.events)) {
        sendJson(res, 400, { error: "events must be an array" });
        return;
      }
      const valid = body.events.every(
        (e) => e && typeof e === "object" && cleanStr(e.id, 60) && cleanStr(e.title, 80)
      );
      if (!valid) {
        sendJson(res, 400, { error: "每個活動都要有 id 和 title" });
        return;
      }
      const oldIds = new Set(readJsonFile(EVENTS_PATH, []).map((e) => e.id));
      writeJsonAtomic(EVENTS_PATH, body.events, (err) => {
        if (err) {
          sendJson(res, 500, { error: "write failed" });
          return;
        }
        const added = body.events.filter((e) => !oldIds.has(e.id) && e.status === "open" && !isPast(e));
        if (added.length) {
          const notices = readJsonFile(NOTICES_PATH, []);
          const now = new Date().toISOString();
          const fresh = added.map((e) => ({
            id: "ev-" + e.id,
            title: "新場次開放報名",
            body: `${e.date}${e.time ? " " + e.time : ""}｜${e.title}`,
            eventId: e.id,
            createdAt: now,
          }));
          writeJsonAtomic(NOTICES_PATH, [...notices, ...fresh], () => {});
        }
        sendJson(res, 200, { success: true });
      });
    });
    return;
  }

  // 會員空檔重疊：GET /api/admin/availability → { "YYYY-MM-DD": { day: [names], night: [names] } }
  if (req.method === "GET" && pathname === "/api/admin/availability") {
    const members = readJsonFile(MEMBERS_PATH, {});
    const dates = {};
    for (const m of Object.values(members)) {
      if (m.seeded || !m.availability) continue;
      const who = m.nickname || m.name || "?";
      for (const [d, slot] of Object.entries(m.availability)) {
        const cell = (dates[d] = dates[d] || { day: [], night: [] });
        if (slot === "day" || slot === "both") cell.day.push(who);
        if (slot === "night" || slot === "both") cell.night.push(who);
      }
    }
    sendJson(res, 200, { dates });
    return;
  }

  // 人氣數據：GET /api/admin/stats?days=N（proxy AdMan 站點分析）
  if (req.method === "GET" && pathname === "/api/admin/stats") {
    const admanApi = (ENV.ADMAN_API || "").replace(/\/$/, "");
    if (!admanApi || !ENV.ADMAN_TOKEN || !ENV.ADMAN_SITE) {
      sendJson(res, 503, { error: "analytics not configured" });
      return;
    }
    const days = Math.min(365, Math.max(1, parseInt(new URL(req.url, "http://x").searchParams.get("days"), 10) || 7));
    fetch(`${admanApi}/api/stats?siteKey=${ENV.ADMAN_SITE}&days=${days}`, {
      headers: { Authorization: "Bearer " + ENV.ADMAN_TOKEN },
    })
      .then((r) => r.json())
      .then((d) => sendJson(res, 200, d))
      .catch(() => sendJson(res, 502, { error: "stats upstream error" }));
    return;
  }

  // 發通知：POST /api/admin/notify {audience, subject, message}
  // audience: "members"（全會員）| "waitlist"（先加入名單）| "event:{id}"（某場報名者）
  // 有 email（會員）走 mailer 寄信；只有 LINE/電話的回 manual 名單給管理員手動私訊
  if (req.method === "POST" && pathname === "/api/admin/notify") {
    readJsonBody(req, res, (body) => {
      const audience = cleanStr(body.audience, 80);
      const subject = cleanStr(body.subject, 120);
      const message = cleanStr(body.message, 2000);
      if (!audience || !subject || !message) {
        sendJson(res, 400, { error: "audience、subject、message 都要填" });
        return;
      }
      const members = readJsonFile(MEMBERS_PATH, {});
      const signups = readJsonFile(SIGNUPS_PATH, []);
      let targets = [];
      if (audience === "members") {
        targets = Object.values(members).map((m) => ({
          name: m.nickname || m.name || "",
          contact: m.contact || "",
          email: m.email || "",
        }));
      } else {
        const eventId = audience === "waitlist" ? null : audience.replace(/^event:/, "");
        targets = signups
          .filter((s) => (audience === "waitlist" ? !s.eventId : s.eventId === eventId))
          .map((s) => {
            const m = s.memberSub ? members[s.memberSub] : null;
            return { name: s.name, contact: s.contact, email: (m && m.email) || "" };
          });
      }
      const emails = [...new Set(targets.filter((t) => t.email).map((t) => t.email))];
      const manual = targets.filter((t) => !t.email).map(({ name, contact }) => ({ name, contact }));
      const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const siteUrl = (ENV.SITE_URL || "").replace(/\/$/, "");
      const html =
        '<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:16px">' +
        '<h2 style="color:#e2572b">Chill Club 揪可樂</h2>' +
        `<p style="white-space:pre-line;line-height:1.8">${esc(message)}</p>` +
        (siteUrl ? `<p style="margin-top:24px"><a href="${siteUrl}" style="color:#e2572b">看最新場次、報名 →</a></p>` : "") +
        "</div>";
      const mailerUrl = (ENV.MAILER_URL || "http://localhost:4018").replace(/\/$/, "");
      (async () => {
        let sent = 0;
        let failedCount = 0;
        for (const to of emails) {
          try {
            const r = await fetch(mailerUrl + "/api/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ to, subject, html }),
            });
            if (r.ok) sent += 1;
            else failedCount += 1;
          } catch (err) {
            failedCount += 1;
          }
        }
        sendJson(res, 200, { sent, failed: failedCount, totalEmails: emails.length, manual });
      })();
    });
    return;
  }

  // 刪除報名（亂填/騙地址的）：DELETE /api/admin/signups/{id}
  const md = pathname.match(/^\/api\/admin\/signups\/([a-f0-9]{16})$/);
  if (req.method === "DELETE" && md) {
    const signups = readJsonFile(SIGNUPS_PATH, []);
    if (!signups.some((s) => s.id === md[1])) {
      sendJson(res, 404, { error: "signup not found" });
      return;
    }
    const gone = signups.find((s) => s.id === md[1]);
    const rest = signups.filter((s) => s.id !== md[1]);
    writeJsonAtomic(SIGNUPS_PATH, rest, (err) => {
      if (err) {
        sendJson(res, 500, { error: "write failed" });
        return;
      }
      sendJson(res, 200, { success: true });
      // 刪單 → Telegram：刪了誰、這場剩幾人
      if (gone.eventId) {
        const ev = readJsonFile(EVENTS_PATH, []).find((e) => e.id === gone.eventId);
        notifyTg(changeMessage("🗑 刪除報名", ev, gone, countFor(rest, gone.eventId)));
      }
    });
    return;
  }

  // 標記已匯款：PATCH /api/admin/signups/{id} {paid: true|false}
  const m = pathname.match(/^\/api\/admin\/signups\/([a-f0-9]{16})$/);
  if (req.method === "PATCH" && m) {
    readJsonBody(req, res, (body) => {
      const signups = readJsonFile(SIGNUPS_PATH, []);
      if (!signups.some((s) => s.id === m[1])) {
        sendJson(res, 404, { error: "signup not found" });
        return;
      }
      const next = signups.map((s) =>
        s.id === m[1]
          ? { ...s, paid: body.paid === true, paidAt: body.paid === true ? s.paidAt || new Date().toISOString() : undefined }
          : s
      );
      writeJsonAtomic(SIGNUPS_PATH, next, (err) => {
        if (err) {
          sendJson(res, 500, { error: "write failed" });
          return;
        }
        sendJson(res, 200, { success: true });
        // 標記付款 → Telegram
        const row = next.find((s) => s.id === m[1]);
        const ev = row.eventId ? readJsonFile(EVENTS_PATH, []).find((e) => e.id === row.eventId) : null;
        notifyTg(changeMessage(body.paid === true ? "💰 標記已付款" : "↩️ 取消已付款", ev, row, countFor(next, row.eventId)));
      });
    });
    return;
  }

  sendJson(res, 404, { error: "not found" });
};

/* ---------- 靜態檔 ---------- */

// CF 對 .js/.css 會蓋 4 小時瀏覽器快取（無視 origin header），
// 所以 HTML 裡的資產網址帶 __BUILD__ 版本號，每次部署重啟自動換新
const BUILD_ID = Date.now().toString(36);

const sendFile = (res, filePath, longCache) => {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") {
    const html = fs.readFileSync(filePath, "utf8").replace(/__BUILD__/g, BUILD_ID);
    res.writeHead(200, { "Content-Type": MIME[ext], "Cache-Control": "no-cache" });
    res.end(html);
    return;
  }
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    // 帶 ?v= 版本號的資產內容不會變 → 快取一年；沒帶的維持即時
    "Cache-Control": longCache ? "public, max-age=31536000, immutable" : "no-cache",
  });
  fs.createReadStream(filePath).pipe(res);
};

// /signup?event=xxx：該場標題/介紹/海報動態塞進 OG，分享連結有專屬預覽卡
const escHtml = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const OG_WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const sendSignupHtml = (req, res) => {
  const file = path.join(PUBLIC_DIR, "signup.html");
  if (!fs.existsSync(file)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
    return;
  }
  let html = fs.readFileSync(file, "utf8").replace(/__BUILD__/g, BUILD_ID);
  const evId = new URL(req.url, "http://x").searchParams.get("event") || "";
  const ev = readJsonFile(EVENTS_PATH, []).find(
    (e) => e.id === evId && e.status === "open" && !isPast(e) && e.ended !== true
  );
  if (ev) {
    const d = new Date(String(ev.date) + "T00:00:00");
    const md = Number.isNaN(d.getTime()) ? ev.date : `${d.getMonth() + 1}/${d.getDate()}（週${OG_WEEKDAYS[d.getDay()]}）`;
    const title = `${ev.title}｜${md} ${ev.time || ""}`.trim();
    const parts = [];
    if (ev.note) parts.push(String(ev.note).slice(0, 100));
    const tail = [!ev.hideVenue && ev.location ? ev.location : "", ev.fee != null ? `報名費 $${ev.fee}` : ""]
      .filter(Boolean)
      .join("・");
    if (tail) parts.push(tail);
    const desc = parts.join(" ") || "一分鐘填完報名，下一場小聚見。";
    // OG 圖：優先用場次專屬橫版 og 圖（1200x630 品牌模板），海報是直式、直接當卡會被裁爛
    const img = ev.og ? "https://wemeet.pipee.tw" + ev.og : "https://wemeet.pipee.tw/og.png";
    // 一律用 replacer function，避免內容裡的 $ 被當群組參照
    html = html
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(title)}｜Chill Club 揪可樂</title>`)
      .replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${escHtml(desc)}"`)
      .replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${escHtml(title)}"`)
      .replace(/<meta property="og:description" content="[^"]*"/, () => `<meta property="og:description" content="${escHtml(desc)}"`)
      .replace(/<meta property="og:image" content="[^"]*"/, () => `<meta property="og:image" content="${escHtml(img)}"`);
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};

// /e/{id}：Luma 式活動獨立頁 — 注入該場專屬 OG + 公開資料（分享連結有專屬預覽卡）
const sendEventHtml = (req, res, evId) => {
  const ev = publicEvents().find((e) => e.id === evId);
  const file = path.join(PUBLIC_DIR, "event.html");
  if (!ev || !fs.existsSync(file)) {
    res.writeHead(302, { Location: "/#events" });
    res.end();
    return;
  }
  let html = fs.readFileSync(file, "utf8").replace(/__BUILD__/g, BUILD_ID);
  const d = new Date(String(ev.date) + "T00:00:00");
  const md = Number.isNaN(d.getTime()) ? ev.date : `${d.getMonth() + 1}/${d.getDate()}（週${OG_WEEKDAYS[d.getDay()]}）`;
  const title = `${ev.title}｜${md} ${ev.time || ""}`.trim();
  const parts = [];
  if (ev.desc || ev.note) parts.push(String(ev.desc || ev.note).replace(/\s+/g, " ").slice(0, 100));
  const tail = [ev.location || "", ev.fee != null ? `報名費 $${ev.fee}` : ""].filter(Boolean).join("・");
  if (tail) parts.push(tail);
  const desc = parts.join(" ") || "揪可樂小聚，看對頻直接報名，下一場見。";
  // OG 圖優先序：場次橫版 og 圖 → 第一張現場回顧照 → 讀書會主題插畫 → 站的通用圖
  const firstPhoto = Array.isArray(ev.photos) && ev.photos[0] ? ev.photos[0] : "";
  const themeImg = ev.type === "book" ? "/media/theme-reading.jpg" : "";
  const fallback = firstPhoto || themeImg;
  const img = ev.og
    ? "https://wemeet.pipee.tw" + ev.og
    : fallback
      ? "https://wemeet.pipee.tw" + fallback
      : "https://wemeet.pipee.tw/og.png";
  const pageUrl = "https://wemeet.pipee.tw/e/" + encodeURIComponent(ev.id);
  // 一律用 replacer function，避免內容裡的 $ 被當群組參照；JSON 內 < 轉義防 </script> 斷標
  html = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(title)}｜Chill Club 揪可樂</title>`)
    .replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${escHtml(desc)}"`)
    .replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${escHtml(title)}"`)
    .replace(/<meta property="og:description" content="[^"]*"/, () => `<meta property="og:description" content="${escHtml(desc)}"`)
    .replace(/<meta property="og:image" content="[^"]*"/, () => `<meta property="og:image" content="${escHtml(img)}"`)
    .replace(/<meta property="og:url" content="[^"]*"/, () => `<meta property="og:url" content="${escHtml(pageUrl)}"`)
    .replace("window.__EVENT__ = null", () => "window.__EVENT__ = " + JSON.stringify(ev).replace(/</g, "\\u003c"));
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};

// 公開報名牆：只回該場非候補報名者的稱呼（社交證明）；ratio 場次不洩漏人數
const handleAttendees = (res, evId) => {
  const ev = readJsonFile(EVENTS_PATH, []).find((e) => e.id === evId && e.status !== "hidden");
  if (!ev) {
    sendJson(res, 404, { error: "event not found" });
    return;
  }
  if (ev.ratio) {
    sendJson(res, 200, { names: [], more: 0 });
    return;
  }
  // 有公開名片的揪咖帶頭貼和名片網址，點了看名片
  const people = kaka.comingTo(evId, readJsonFile(SIGNUPS_PATH, []), readJsonFile(MEMBERS_PATH, {}));
  const shown = people.slice(0, 20);
  sendJson(res, 200, { names: shown.map((p) => p.name), people: shown, more: Math.max(0, people.length - 20) });
};

// 影音串流：支援 Range（iOS/Safari 播 mp4/mp3 與 seek 必要）
const sendVideo = (req, res, filePath) => {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
    return;
  }
  const size = fs.statSync(filePath).size;
  const mediaType = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  const base = { "Content-Type": mediaType, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
  const m = (req.headers.range || "").match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? parseInt(m[1], 10) : 0;
    const end = Math.min(m[2] ? parseInt(m[2], 10) : size - 1, size - 1);
    if (Number.isNaN(start) || start >= size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...base, "Content-Length": size });
  fs.createReadStream(filePath).pipe(res);
};

const serveStatic = (req, res, urlPath, longCache) => {
  let filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  const mediaExt = path.extname(filePath).toLowerCase();
  if (mediaExt === ".mp4" || mediaExt === ".mp3") {
    sendVideo(req, res, filePath);
    return;
  }
  sendFile(res, filePath, longCache);
};

/* ---------- 路由 ---------- */

const handleRequest = (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
  } catch (err) {
    res.writeHead(400).end("Bad Request");
    return;
  }

  // 健檢。刻意「一律回 200」:JWKS 抓不到時重啟這個服務救不了（問題在上游）,
  // 而 cloudpipe 的 watchdog 探的就是這支 → 回 5xx 只會換來無用的重啟迴圈。
  // 但依賴的狀態一定要露出來,否則就是 areyoubot 那種「全部 401 卻一片綠燈」。
  //
  // ⚠️ 公開版只給最小狀態。完整 stats() 會洩漏內部 JWKS 網址,而且 lastMissKid
  // 是「呼叫端送來的 kid」—— 原樣回去等於反射式資訊外流（我在 selfize 犯過）。
  if (req.method === "GET" && pathname === "/api/health") {
    const s = lmuVerifier.stats();
    sendJson(res, 200, {
      ok: true,
      service: "wemeet",
      jwks: { ok: s.keys > 0, keys: s.keys, degraded: s.stale },
    });
    return;
  }

  if (mailbox.handlePublic(req, res, pathname)) return;
  if (req.method === "GET" && pathname === "/api/events") {
    sendJson(res, 200, { events: publicEvents() });
    return;
  }
  const mAtt = pathname.match(/^\/api\/events\/([\w.-]+)\/attendees$/);
  if (req.method === "GET" && mAtt) {
    handleAttendees(res, mAtt[1]);
    return;
  }
  if (postGift(req, res, pathname)) return;
  // 關於我：Jeffrey 的 Quickky 名片和卡片（src/about.js）
  if (req.method === "GET" && pathname === "/api/about") {
    // 正經自我介紹：後台文章裡網址代號 about 的那篇（留草稿就不會出現在部落格列表）
    const introPost = readJsonFile(POSTS_PATH, []).find((p) => p.slug === "about");
    aboutPage.load().then((data) =>
      sendJson(res, 200, { ...(data || {}), introMd: introPost ? introPost.md || "" : "" })
    );
    return;
  }
  if (req.method === "GET" && pathname === "/api/posts") {
    sendJson(res, 200, { posts: publicPosts() });
    return;
  }
  // 許願牆：報名者許願想讀的書（answers[wishAsk]），下一位填表的人看得到
  const mWish = pathname.match(/^\/api\/events\/([\w.-]+)\/wishes$/);
  if (req.method === "GET" && mWish) {
    const ev = readJsonFile(EVENTS_PATH, []).find((e) => e.id === mWish[1] && e.status !== "hidden");
    if (!ev || typeof ev.wishAsk !== "number") {
      sendJson(res, 200, { wishes: [] });
      return;
    }
    const wishes = readJsonFile(SIGNUPS_PATH, [])
      .filter((s) => s.eventId === ev.id && Array.isArray(s.answers) && s.answers[ev.wishAsk])
      .map((s) => ({ wish: cleanStr(s.answers[ev.wishAsk], 100), name: cleanStr(s.name, 12) }))
      .filter((x) => x.wish)
      .slice(-20);
    sendJson(res, 200, { wishes });
    return;
  }
  if (req.method === "GET" && pathname === "/api/icebreaker") {
    handleIcebreaker(res);
    return;
  }
  if (req.method === "GET" && pathname === "/api/pulse") {
    handlePulse(res);
    return;
  }
  if (req.method === "GET" && pathname === "/api/reelplay") {
    handleReelplay(res);
    return;
  }
  if (req.method === "POST" && pathname === "/api/signup-photo") {
    handleSignupPhoto(req, res);
    return;
  }
  const mp = pathname.match(/^\/api\/admin\/photo\/(sp_[a-f0-9]{20}\.(?:jpg|png|webp))$/);
  if (req.method === "GET" && mp) {
    if (!requireAdmin(req, res)) return;
    sendFile(res, path.join(UPLOADS_DIR, mp[1]));
    return;
  }
  if (req.method === "POST" && pathname === "/api/signup") {
    handleSignup(req, res);
    return;
  }
  if (pathname === "/api/me") {
    handleMe(req, res);
    return;
  }
  // 會員站內通知：廣播（新場次）+ 個人（報名成功/匯款確認），含未讀數
  if (req.method === "GET" && pathname === "/api/me/notices") {
    const payload = lmuUser(req);
    if (!payload) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const events = readJsonFile(EVENTS_PATH, []);
    const broadcast = readJsonFile(NOTICES_PATH, []).map((n) => ({ ...n, kind: "broadcast" }));
    const personal = readJsonFile(SIGNUPS_PATH, [])
      .filter((s) => s.memberSub === payload.sub)
      .flatMap((s) => {
        const ev = events.find((e) => e.id === s.eventId);
        const evName = ev ? `${ev.date} ${ev.title}` : "";
        const list = [
          {
            id: "su-" + s.id,
            title: "報名成功",
            body: ev
              ? `已收到你的報名：${evName}，名額已保留。${ev.fee === 0 ? "免報名費（餐點自付）" : `報名費 ${ev.fee != null ? ev.fee : 50} 元${ev.prepay ? "先匯款鎖定名額（報名完成頁有帳號）" : "當天現場繳就好"}`}，到時見！`
              : "已加入開團通知名單，下次開團第一個告訴你。",
            createdAt: s.createdAt,
            kind: "personal",
          },
        ];
        if (s.paid && s.paidAt) {
          list.push({
            id: "pd-" + s.id,
            title: "款項確認・名額鎖定 ✓",
            body: `${evName || "你的報名"} 費用已確認，名額鎖定，到時見！`,
            createdAt: s.paidAt,
            kind: "personal",
          });
        }
        return list;
      });
    const kakaN = kakaLinks.kakaNotices(payload.sub, readJsonFile(KAKA_LINKS_PATH, []), readJsonFile(MEMBERS_PATH, {}), events);
    const all = [...broadcast, ...personal, ...giftNotices(readGiftClaims(), payload.sub), ...kakaN]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 30);
    const me = readJsonFile(MEMBERS_PATH, {})[payload.sub];
    const lastSeen = (me && me.lastSeenNotices) || "";
    const unread = all.filter((n) => String(n.createdAt) > String(lastSeen)).length;
    sendJson(res, 200, { notices: all, unread });
    return;
  }
  // 標記通知已讀
  if (req.method === "POST" && pathname === "/api/me/notices/seen") {
    const payload = lmuUser(req);
    if (!payload) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const members = readJsonFile(MEMBERS_PATH, {});
    const me = members[payload.sub];
    if (!me) {
      sendJson(res, 200, { success: true });
      return;
    }
    writeJsonAtomic(MEMBERS_PATH, { ...members, [payload.sub]: { ...me, lastSeenNotices: new Date().toISOString() } }, () => {
      sendJson(res, 200, { success: true });
    });
    return;
  }
  // 我的報名紀錄（含已解鎖的場地與導航）
  if (req.method === "GET" && pathname === "/api/me/signups") {
    const payload = lmuUser(req);
    if (!payload) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const events = readJsonFile(EVENTS_PATH, []);
    const mine = readJsonFile(SIGNUPS_PATH, [])
      .filter((s) => s.memberSub === payload.sub)
      .map((s) => {
        const ev = events.find((e) => e.id === s.eventId);
        return {
          id: s.id,
          createdAt: s.createdAt,
          paid: s.paid === true,
          event: ev
            ? { title: ev.title, date: ev.date, time: ev.time || "", location: ev.location || "", mapUrl: ev.mapUrl || "", past: isPast(ev) }
            : null,
        };
      })
      .reverse();
    sendJson(res, 200, { signups: mine });
    return;
  }
  // 首頁 Chill 友牆：opt-in 且有連卡的會員，只露暱稱/自介/卡片
  // 揪可樂沙龍：職人＋免費課程（salon.json → src/salon.js）
  if (teaRoutes(req, res, pathname)) return;
  if (kakaRoutes(req, res, pathname)) return;
  if (livePhotos(req, res, pathname)) return;
  if (postImages(req, res, pathname)) return;
  if (req.method === "GET" && pathname === "/api/salon") {
    sendJson(res, 200, salonView(readJsonFile(path.join(ROOT, "salon.json"), {})));
    return;
  }
  // 人氣統計（部落格側欄，學無名）：POST 算一次造訪（同一個 IP 30 分鐘內只算一次），GET 只看
  if (pathname === "/api/hits" && (req.method === "GET" || req.method === "POST")) {
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
    const state = readJsonFile(HITS_PATH, { total: 0, days: {} });
    const ip = clientIp(req);
    const fresh = req.method === "POST" && !(hitSeen.get(ip) > Date.now() - 30 * 60 * 1000);
    if (!fresh) {
      sendJson(res, 200, countsOf(state, day));
      return;
    }
    hitSeen.set(ip, Date.now());
    if (hitSeen.size > 5000) hitSeen.clear();
    const next = addHit(state, day);
    writeJsonAtomic(HITS_PATH, next, () => sendJson(res, 200, countsOf(next, day)));
    return;
  }
  if (req.method === "GET" && pathname === "/api/wall") {
    const members = Object.values(readJsonFile(MEMBERS_PATH, {}))
      .filter((m) => m.showOnWall === true && m.quickkyUrl)
      .map(({ nickname, bio, quickkyUrl, quickkyAvatar, quickkyBio }) => ({
        nickname,
        bio: bio || quickkyBio || "",
        quickkyUrl,
        avatarUrl: quickkyAvatar || "",
      }))
      .sort(() => Math.random() - 0.5);
    sendJson(res, 200, { wall: members });
    return;
  }
  // 已報名者回查場地：POST /api/venue-lookup {contact} → 未過期場次的場地與導航
  if (req.method === "POST" && pathname === "/api/venue-lookup") {
    if (rateLimited(clientIp(req))) {
      sendJson(res, 429, { error: "查詢太頻繁，休息一下再試" });
      return;
    }
    readJsonBody(req, res, (body) => {
      const norm = (v) => String(v || "").trim().toLowerCase();
      const contact = norm(body.contact);
      if (!contact) {
        sendJson(res, 400, { error: "輸入你報名時填的 LINE ID 或電話" });
        return;
      }
      const events = readJsonFile(EVENTS_PATH, []);
      const mine = readJsonFile(SIGNUPS_PATH, [])
        .filter((x) => x.eventId && norm(x.contact) === contact)
        .map((x) => events.find((e) => e.id === x.eventId))
        .filter((e) => e && !(isPast(e) || e.ended === true))
        .map((e) => ({ title: e.title, date: e.date, time: e.time || "", location: e.location || "", mapUrl: e.mapUrl || "" }));
      sendJson(res, 200, { found: mine });
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/webhooks/letmeuse") {
    handleLmuWebhook(req, res);
    return;
  }
  if (pathname.startsWith("/api/admin/")) {
    handleAdmin(req, res, pathname);
    return;
  }
  if (pathname === "/admin") {
    sendFile(res, path.join(PUBLIC_DIR, "admin.html"));
    return;
  }
  if (pathname === "/signup") {
    sendSignupHtml(req, res);
    return;
  }
  const mEv = pathname.match(/^\/e\/([\w.-]+)$/);
  if (mEv) {
    sendEventHtml(req, res, mEv[1]);
    return;
  }
  if (pathname === "/sitemap.xml") {
    sendSitemap(res);
    return;
  }
  if (pathname === "/blog" || pathname === "/blog/") {
    sendFile(res, path.join(PUBLIC_DIR, "blog.html"));
    return;
  }
  if (pathname === "/salon" || pathname === "/salon/") {
    sendFile(res, path.join(PUBLIC_DIR, "salon.html"));
    return;
  }
  if (pathname === "/about" || pathname === "/about/") {
    sendPostHtml(req, res, ABOUT_SLUG);
    return;
  }
  const mBlog = pathname.match(/^\/blog\/([a-z0-9-]{1,80})$/);
  if (mBlog) {
    sendPostHtml(req, res, mBlog[1]);
    return;
  }
  if (pathname === "/tea" || pathname === "/tea/") {
    sendFile(res, path.join(PUBLIC_DIR, "tea.html"));
    return;
  }
  if (pathname === "/me") {
    sendFile(res, path.join(PUBLIC_DIR, "me.html"));
    return;
  }
  if (pathname === "/sso") {
    sendFile(res, path.join(PUBLIC_DIR, "sso.html"));
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "method not allowed" });
    return;
  }
  serveStatic(req, res, pathname, /[?&]v=/.test(req.url || ""));
};

const server = http.createServer((req, res) => {
  // 全域安全標頭
  res.setHeader("X-Content-Type-Options", "nosniff");
  // SAMEORIGIN：活動頁用 iframe 內嵌自家報名表單（外站仍不可嵌）
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  try {
    handleRequest(req, res);
  } catch (err) {
    console.error("request error:", err);
    if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
    else res.end();
  }
});

// 單一非同步錯誤不讓整台掛掉（記錄後續命）
process.on("uncaughtException", (err) => console.error("uncaught:", err));
process.on("unhandledRejection", (err) => console.error("unhandled:", err));

ensureData();
server.listen(PORT, async () => {
  process.stdout.write(`wemeet server listening on :${PORT}\n`);
  // JWKS 開機預熱。必須做,因為 verifySync 在快取 miss 時一律 fail-closed ——
  // 不預熱的話重啟後「第一個」請求就算帶完全有效的 token 也會 401,使用者看到
  // 的是「我的登入壞了」。
  //
  // 而且一定要把結果印出來:LetMeUse 的 signAccessToken 在 env 掉了的時候會
  // 無聲退回 HS256,那時候全生態同時 401 且零線索,這一行是唯一的早期訊號。
  const s = await lmuVerifier.ready();
  if (!s.keys) {
    process.stderr.write(`[wemeet] JWKS 預熱沒拿到金鑰 — 所有登入會 401: ${s.lastError}\n`);
  } else {
    process.stdout.write(`[wemeet] JWKS ready (${s.keys} key(s), kid=${s.kids.join(",")})\n`);
  }
});
