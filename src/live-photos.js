// 現場照片牆：小聚當天大家掃 QR 傳照片 → 投影的牆即時出現 → 揪編按一下，整批發成一篇 Threads（經 PooPi）。
// 頁面：/e/{id}/snap（傳照片）、/e/{id}/wall（照片牆＋發文）。圖檔：/snap-img/lp_*.jpg
// 防外人：QR 帶通關碼（ADMIN_TOKEN 算出來，每場不同），而且只有活動當天收照片。
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const EVENT_RE = "([a-z0-9-]{3,60})";
const MAX_PHOTOS = 120; // 一場最多收幾張
const MAX_POST = 20; // Threads 一篇最多 20 張
const MAX_BYTES = 5 * 1024 * 1024;
const BODY_MAX = 7.5 * 1024 * 1024; // base64 會比原檔大約 1/3
const IP_LIMIT = 40; // 全場共用一個 Wi-Fi IP，所以比全站的 5 次寬很多
const IP_WINDOW_MS = 10 * 60 * 1000;

/** 每場的通關碼：4 位數字，由後台密碼算出來，不用另外存。 */
const snapCode = (secret, eventId) =>
  String(parseInt(crypto.createHmac("sha256", String(secret)).update("snap:" + eventId).digest("hex").slice(0, 8), 16) % 10000).padStart(4, "0");

/** 活動當天（台北時間）才收照片；前一天晚上和隔天早上也算，留點彈性給跨夜場。 */
const isOpenDay = (ev, now = Date.now()) => {
  if (!ev || !ev.date) return false;
  const start = Date.parse(ev.date + "T00:00:00+08:00");
  return now >= start - 6 * 3600e3 && now < start + 30 * 3600e3;
};

/** JPG 或 PNG，回副檔名；其他回 null。 */
const imageKind = (buf) => {
  if (!buf || buf.length < 8) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
};

/** 要發出去的照片：沒被藏起來的，照上傳順序，最多 20 張（太多就取最新的 20 張）。 */
const pickForPost = (photos) => photos.filter((p) => !p.hidden).slice(-MAX_POST);

/**
 * @param {{ dataPath: string, uploadsDir: string, publicDir: string, secret: string,
 *           readEvents: () => any[], sendJson: Function, sendFile: Function, requireAdmin: Function,
 *           clientIp: Function, trypost: { url: string, key: string, account: string }, now?: () => number }} deps
 */
function createLivePhotos(deps) {
  const now = deps.now || Date.now;
  let state = (() => {
    try {
      return JSON.parse(fs.readFileSync(deps.dataPath, "utf8"));
    } catch {
      return {};
    }
  })();
  let writing = Promise.resolve();
  const save = () => {
    const snapshot = JSON.stringify(state, null, 2);
    writing = writing.then(
      () =>
        new Promise((resolve) => {
          const tmp = deps.dataPath + ".tmp";
          fs.writeFile(tmp, snapshot, "utf8", (err) => (err ? resolve() : fs.rename(tmp, deps.dataPath, () => resolve())));
        })
    );
    return writing;
  };
  const eventOf = (id) => (deps.readEvents() || []).find((e) => e && e.id === id);
  const entryOf = (id) => state[id] || { photos: [], posted: null };
  const setEntry = (id, entry) => {
    state = { ...state, [id]: entry };
    return save();
  };
  const codeOf = (id) => snapCode(deps.secret, id);
  const publicPhotos = (id) => entryOf(id).photos.filter((p) => !p.hidden).map((p) => ({ id: p.id, url: "/snap-img/" + p.id }));

  const ipHits = new Map();
  const ipLimited = (ip) => {
    const t = now();
    const kept = (ipHits.get(ip) || []).filter((x) => t - x < IP_WINDOW_MS);
    ipHits.set(ip, kept.length >= IP_LIMIT ? kept : [...kept, t]);
    return kept.length >= IP_LIMIT;
  };

  const readBody = (req, res, cb) => {
    let size = 0;
    const chunks = [];
    let over = false;
    req.on("data", (c) => {
      size += c.length;
      if (size > BODY_MAX) {
        over = true;
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("close", () => over && !res.headersSent && deps.sendJson(res, 413, { error: "照片太大了，換一張試試" }));
    req.on("end", () => {
      if (over) return;
      try {
        cb(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        deps.sendJson(res, 400, { error: "資料格式不對" });
      }
    });
  };

  const handleUpload = (req, res, id) => {
    const ev = eventOf(id);
    if (!ev) return deps.sendJson(res, 404, { error: "找不到這場小聚" });
    if (!isOpenDay(ev, now())) return deps.sendJson(res, 403, { error: "這場現在沒有開放傳照片" });
    if (ipLimited(deps.clientIp(req))) return deps.sendJson(res, 429, { error: "傳太快了，等一下再試" });
    readBody(req, res, (body) => {
      if (String(body.c || "") !== codeOf(id)) return deps.sendJson(res, 403, { error: "通關碼不對，重新掃一次螢幕上的 QR" });
      const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ""));
      const buf = m ? Buffer.from(m[1], "base64") : null;
      const kind = imageKind(buf);
      if (!kind || buf.length > MAX_BYTES) return deps.sendJson(res, 400, { error: "只收 JPG 或 PNG 照片，5MB 以內" });
      const entry = entryOf(id);
      if (entry.photos.length >= MAX_PHOTOS) return deps.sendJson(res, 409, { error: "這場照片已經收滿了，謝謝你！" });
      const name = "lp_" + crypto.randomBytes(10).toString("hex") + "." + kind;
      fs.writeFile(path.join(deps.uploadsDir, name), buf, (err) => {
        if (err) return deps.sendJson(res, 500, { error: "存檔失敗，再試一次" });
        const latest = entryOf(id);
        setEntry(id, { ...latest, photos: [...latest.photos, { id: name, at: now(), hidden: false }] });
        deps.sendJson(res, 200, { ok: true, url: "/snap-img/" + name });
      });
    });
  };

  const trypostStatus = async (postId) => {
    const t = deps.trypost;
    try {
      const r = await fetch(`${t.url}/api/integration/posts?ids=${postId}`, { headers: { Authorization: "Bearer " + t.key } });
      const data = await r.json();
      const row = Array.isArray(data) ? data[0] : (data.posts || [])[0];
      return row ? { status: row.status, url: row.url || null, error: row.error || null } : null;
    } catch {
      return null;
    }
  };

  const handlePost = (req, res, id) => {
    const t = deps.trypost;
    if (!t.url || !t.key || !t.account) return deps.sendJson(res, 503, { error: "還沒設定 PooPi（TRYPOST_URL / TRYPOST_API_KEY / TRYPOST_ACCOUNT）" });
    readBody(req, res, async (body) => {
      const entry = entryOf(id);
      if (entry.posted && !body.again) return deps.sendJson(res, 409, { error: "這場已經發過了", posted: entry.posted });
      const chosen = pickForPost(entry.photos);
      if (!chosen.length) return deps.sendJson(res, 400, { error: "還沒有照片可以發" });
      const caption = String(body.caption || "").trim();
      if (!caption) return deps.sendJson(res, 400, { error: "要寫文案" });
      const form = new FormData();
      form.set("platform", "threads");
      form.set("account", t.account);
      form.set("caption", caption);
      form.set("when", "now");
      for (const r of (Array.isArray(body.replies) ? body.replies : []).map((x) => String(x).trim()).filter(Boolean)) form.append("reply", r);
      for (const p of chosen) {
        const bytes = fs.readFileSync(path.join(deps.uploadsDir, p.id));
        form.append("file", new Blob([bytes], { type: p.id.endsWith(".png") ? "image/png" : "image/jpeg" }), p.id);
      }
      try {
        const r = await fetch(`${t.url}/api/integration/posts`, { method: "POST", headers: { Authorization: "Bearer " + t.key }, body: form });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data.id) return deps.sendJson(res, 502, { error: "PooPi 沒收下：" + (data.error || r.status) });
        const posted = { postId: data.id, at: now(), count: chosen.length };
        await setEntry(id, { ...entryOf(id), posted });
        deps.sendJson(res, 200, { ok: true, posted });
      } catch {
        deps.sendJson(res, 502, { error: "連不到 PooPi，再按一次" });
      }
    });
  };

  const handleAdmin = async (req, res, id, action) => {
    if (!deps.requireAdmin(req, res)) return;
    const ev = eventOf(id);
    if (!ev) return deps.sendJson(res, 404, { error: "找不到這場小聚" });
    if (req.method === "GET" && !action) {
      const entry = entryOf(id);
      const status = entry.posted ? await trypostStatus(entry.posted.postId) : null;
      return deps.sendJson(res, 200, {
        event: { id: ev.id, title: ev.title, date: ev.date, time: ev.time },
        code: codeOf(id),
        open: isOpenDay(ev, now()),
        photos: entry.photos.map((p) => ({ id: p.id, url: "/snap-img/" + p.id, hidden: !!p.hidden, at: p.at })),
        willPost: pickForPost(entry.photos).length,
        posted: entry.posted ? { ...entry.posted, ...(status || {}) } : null,
      });
    }
    if (req.method === "POST" && action === "hide") {
      return readBody(req, res, (body) => {
        const entry = entryOf(id);
        const photos = entry.photos.map((p) => (p.id === body.photo ? { ...p, hidden: !!body.hidden } : p));
        setEntry(id, { ...entry, photos }).then(() => deps.sendJson(res, 200, { ok: true }));
      });
    }
    if (req.method === "POST" && action === "post") return handlePost(req, res, id);
    deps.sendJson(res, 405, { error: "method not allowed" });
  };

  /** 回 true 代表這個請求歸照片牆處理。 */
  return function route(req, res, pathname) {
    let m;
    if (req.method === "GET" && (m = pathname.match(new RegExp(`^/e/${EVENT_RE}/(snap|wall)/?$`)))) {
      deps.sendFile(res, path.join(deps.publicDir, m[2] === "snap" ? "snap.html" : "snap-wall.html"));
      return true;
    }
    if (req.method === "GET" && (m = pathname.match(/^\/snap-img\/(lp_[a-f0-9]{20}\.(?:jpg|png))$/))) {
      deps.sendFile(res, path.join(deps.uploadsDir, m[1]), true);
      return true;
    }
    if ((m = pathname.match(new RegExp(`^/api/snap/${EVENT_RE}$`)))) {
      const id = m[1];
      if (req.method === "POST") handleUpload(req, res, id);
      else if (req.method === "GET") {
        const url = new URL(req.url, "http://x");
        if (url.searchParams.get("c") !== codeOf(id) || !eventOf(id)) deps.sendJson(res, 403, { error: "通關碼不對" });
        else deps.sendJson(res, 200, { photos: publicPhotos(id) });
      } else deps.sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    if ((m = pathname.match(new RegExp(`^/api/admin/snap/${EVENT_RE}(?:/(hide|post))?$`)))) {
      handleAdmin(req, res, m[1], m[2]).catch(() => !res.headersSent && deps.sendJson(res, 500, { error: "internal error" }));
      return true;
    }
    return false;
  };
}

module.exports = { createLivePhotos, snapCode, isOpenDay, imageKind, pickForPost };
