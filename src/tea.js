// 1 元紅茶：固定福利頁 /tea
// 流程：填 30 秒問卷 → 複製文案、下載圖卡、發 Threads + IG 限動 → 貼回 Threads 貼文網址 → 拿兌換號碼（給揪編看、付 1 元）
// 活動沒開／領完時，同一頁改顯示下一場小聚和官方帳號，流量不浪費。
// 設定在 data/tea.json（active、date、time、area 對外區域、place 確切地點、limit），領取紀錄在 data/tea-claims.json。
const crypto = require("crypto");

const MAX_CLAIMS = 5000;

// 每題都要能拿來決定「做什麼賣給誰、賣多少」
const SURVEY = [
  { key: "job", label: "你現在是？", options: ["學生", "上班族", "工程師、設計", "老闆、接案", "其他"] },
  { key: "use", label: "你現在用 AI 在做什麼？（可複選）", multi: true, options: ["寫文案、回訊息", "工作報告、Excel", "寫程式、做網站", "做圖、做影片", "查資料、讀書", "還沒在用"] },
  { key: "stuck", label: "你卡在哪？", options: ["不知道能拿來幹嘛", "會用但做不出成品", "做得出來但不會賺錢", "沒時間研究"] },
  { key: "goal", label: "最想用 AI 做出什麼？", options: ["自己的網站、App", "自動化省時間", "接案、副業賺錢", "經營個人品牌、內容"] },
  { key: "paid", label: "花錢買過哪些？（可複選）", multi: true, options: ["AI 訂閱（ChatGPT Plus 等）", "線上課程", "實體課、工作坊", "都沒有"] },
  { key: "budget", label: "有人帶你一步步做出來，你願意花多少？", options: ["免費才來", "500 以內", "500–3000", "3000 以上"] },
];

const cleanAnswers = (raw) => {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const q of SURVEY) {
    const v = src[q.key];
    if (q.multi) {
      const picks = (Array.isArray(v) ? v : []).filter((x) => q.options.includes(x));
      if (!picks.length) return { error: `「${q.label}」還沒選` };
      out[q.key] = [...new Set(picks)];
    } else {
      if (!q.options.includes(v)) return { error: `「${q.label}」還沒選` };
      out[q.key] = v;
    }
  }
  return { answers: out };
};

// @abc、abc、https://www.threads.com/@abc 都收成 abc
const normHandle = (s) => {
  const m = String(s || "").trim().toLowerCase().match(/^(?:https?:\/\/(?:www\.)?threads\.(?:net|com)\/)?@?([a-z0-9._]{1,30})\/?$/);
  return m ? m[1] : "";
};

const isThreadsPost = (url) => /^https:\/\/(www\.)?threads\.(net|com)\/@[\w.]+\/post\/[\w-]+/i.test(String(url || "").trim());

const redeemedCount = (claims) => claims.filter((c) => c.no).length;

// off = 沒開；soldout = 領完；open = 可以領
// endsAt（ISO 時間）過了就自動關，不用人去按
const teaState = (cfg, claims, nowMs = Date.now()) => {
  if (!cfg || cfg.active !== true) return { status: "off", left: 0 };
  if (cfg.endsAt && nowMs > Date.parse(cfg.endsAt)) return { status: "off", left: 0 };
  const limit = Number(cfg.limit) || 30;
  const left = Math.max(0, limit - redeemedCount(claims));
  return { status: left ? "open" : "soldout", left };
};

// 對外只給區域（area）；確切門市、會議室（place）完成任務拿到號碼才看得到，跟小聚「報名後通知地點」同一套
const publicCfg = (cfg) => {
  const { date = "", time = "", area = "", limit = 30, code } = cfg || {};
  return { date, time, area, limit, needCode: Boolean(code) };
};

const claimView = (c, cfg) => ({ id: c.id, name: c.name, handle: c.handle, no: c.no || null, postUrl: c.postUrl || "", ...(c.no ? { place: (cfg && cfg.place) || "" } : {}) });

const surveyMessage = (c, total) =>
  [`🥤 1 元紅茶問卷｜${c.name}（@${c.handle}）`, "", ...SURVEY.map((q) => `${q.label}：${[].concat(c.answers[q.key]).join("、")}`), "", `問卷累計 ${total} 份`].join("\n");

const redeemMessage = (c, left) => `🥤 1 元紅茶 No.${c.no}｜${c.name}（@${c.handle}）\n${c.postUrl}\n\n還剩 ${left} 杯`;

/* ---------- 路由 ----------
   GET  /api/tea                  活動狀態、問卷題目
   POST /api/tea/claim            {name, handle, answers} → {claim}
   GET  /api/tea/claim/{id}       重新整理後拿回自己的進度
   POST /api/tea/claim/{id}/post  {postUrl} → 拿兌換號碼
   GET  /api/admin/tea            後台：設定 + 全部問卷 */
const createTeaRoutes = ({ readCfg, readClaims, writeClaims, sendJson, readJsonBody, requireAdmin, rateLimited, notify = () => {}, now = () => new Date().toISOString(), newId = () => crypto.randomBytes(12).toString("base64url") }) => {
  let cache = null;
  const claims = () => (cache = cache || readClaims());
  const save = (next, cb) => {
    cache = next;
    writeClaims(next, (err) => cb(err));
  };

  return (req, res, pathname) => {
    if (req.method === "GET" && pathname === "/api/tea") {
      sendJson(res, 200, { ...teaState(readCfg(), claims()), config: publicCfg(readCfg()), survey: SURVEY });
      return true;
    }
    if (req.method === "GET" && pathname === "/api/admin/tea") {
      if (!requireAdmin(req, res)) return true;
      sendJson(res, 200, { config: readCfg(), claims: claims(), survey: SURVEY });
      return true;
    }
    // 第一關：先對通關碼，對了才給看問卷
    if (req.method === "POST" && pathname === "/api/tea/code") {
      if (rateLimited(req)) {
        sendJson(res, 429, { error: "太頻繁了，等一下再試" });
        return true;
      }
      readJsonBody(req, res, (body) => {
        const code = String((readCfg() || {}).code || "");
        const ok = !code || String(body.code || "").trim() === code;
        sendJson(res, ok ? 200 : 403, ok ? { ok: true } : { error: "通關碼不對，跟現場的揪編拿" });
      });
      return true;
    }
    if (req.method === "POST" && pathname === "/api/tea/claim") {
      if (rateLimited(req)) {
        sendJson(res, 429, { error: "太頻繁了，等一下再試" });
        return true;
      }
      readJsonBody(req, res, (body) => {
        if (teaState(readCfg(), claims()).status !== "open") {
          sendJson(res, 409, { error: "這次的紅茶領完了" });
          return;
        }
        // 現場通關碼：人到了揪編才講，網路上拿不到
        const code = String((readCfg() || {}).code || "");
        if (code && String(body.code || "").trim() !== code) return sendJson(res, 403, { error: "通關碼不對，跟現場的揪編拿" });
        const handle = normHandle(body.handle);
        if (!handle) return sendJson(res, 400, { error: "Threads 帳號格式不對" });
        const name = String(body.name || "").trim().slice(0, 20) || handle;
        const { answers, error } = cleanAnswers(body.answers);
        if (error) return sendJson(res, 400, { error });
        const dup = claims().find((c) => c.handle === handle);
        if (dup) return sendJson(res, 200, { claim: claimView(dup, readCfg()) });
        const c = { id: newId(), name, handle, answers, createdAt: now() };
        const next = [...claims(), c].slice(-MAX_CLAIMS);
        save(next, (err) => {
          if (err) return sendJson(res, 500, { error: "存不進去，再試一次" });
          sendJson(res, 200, { claim: claimView(c, readCfg()) });
          notify(surveyMessage(c, next.length));
        });
      });
      return true;
    }
    const mGet = pathname.match(/^\/api\/tea\/claim\/([\w-]{8,40})$/);
    if (mGet && req.method === "GET") {
      const c = claims().find((x) => x.id === mGet[1]);
      sendJson(res, c ? 200 : 404, c ? { claim: claimView(c, readCfg()) } : { error: "找不到" });
      return true;
    }
    const mPost = pathname.match(/^\/api\/tea\/claim\/([\w-]{8,40})\/post$/);
    if (mPost && req.method === "POST") {
      readJsonBody(req, res, (body) => {
        const c = claims().find((x) => x.id === mPost[1]);
        if (!c) return sendJson(res, 404, { error: "找不到你的問卷，重新填一次" });
        if (c.no) return sendJson(res, 200, { claim: claimView(c, readCfg()) });
        const postUrl = String(body.postUrl || "").trim().slice(0, 300);
        if (!isThreadsPost(postUrl)) return sendJson(res, 400, { error: "貼上你那篇 Threads 貼文的網址（分享 → 複製連結）" });
        const state = teaState(readCfg(), claims());
        if (state.status !== "open") return sendJson(res, 409, { error: "這次的紅茶剛好領完了" });
        const done = { ...c, postUrl, no: redeemedCount(claims()) + 1, redeemedAt: now() };
        save(claims().map((x) => (x.id === c.id ? done : x)), (err) => {
          if (err) return sendJson(res, 500, { error: "存不進去，再試一次" });
          sendJson(res, 200, { claim: claimView(done, readCfg()) });
          notify(redeemMessage(done, state.left - 1));
        });
      });
      return true;
    }
    return false;
  };
};

module.exports = { SURVEY, cleanAnswers, normHandle, isThreadsPost, teaState, createTeaRoutes };
