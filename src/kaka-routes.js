// 揪咖名片的網址：/@名字（頁面）、/api/kaka/{名字}（資料）、/api/kaka-stats（數字條）、
// /vendor/qrcode.js（名片上的 QR 碼，qrcode-generator，MIT）。
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { cardView, kakaStats } = require("./kaka");
const links = require("./kaka-links");

const SITE = "https://wemeet.pipee.tw";
const SLUG_PATH_RE = /^\/@([A-Za-z0-9_-]{2,30})\/?$/;
const QR_LIB = path.join(__dirname, "..", "node_modules", "qrcode-generator", "qrcode.js");

const escHtml = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * @param {{ readMembers: () => object, readSignups: () => any[], readEvents: () => any[],
 *           sendJson: Function, publicDir: string, buildId: () => string, uploadsDir: string,
 *           lmuUser: Function, rateLimited: Function, readLinks: () => any[], writeLinks: Function }} deps
 */
function createKakaRoutes(deps) {
  const findCard = (slug) => {
    const want = String(slug || "").toLowerCase();
    const member = Object.values(deps.readMembers()).find((m) => m && m.slug && m.slug.toLowerCase() === want);
    return member ? cardView(member, deps.readSignups(), deps.readEvents()) : null;
  };

  const sendCardPage = (res, slug) => {
    const card = findCard(slug);
    const file = path.join(deps.publicDir, "card.html");
    if (!card || !fs.existsSync(file)) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end('<!doctype html><meta charset="utf-8"><title>找不到這張名片</title><p style="font-family:sans-serif;text-align:center;margin-top:20vh">找不到這張揪咖名片。<br><a href="/">回揪可樂</a></p>');
      return;
    }
    const title = `${card.nickname}｜揪咖名片`;
    const desc = [card.job, card.city, card.bio].filter(Boolean).join("・").slice(0, 120) || "在揪可樂認識的朋友。";
    const img = /^https:\/\//.test(card.avatar) ? card.avatar : SITE + "/og.png";
    const html = fs
      .readFileSync(file, "utf8")
      .replace(/__BUILD__/g, deps.buildId())
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(title)}｜Chill Club 揪可樂</title>`)
      .replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${escHtml(desc)}"`)
      .replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${escHtml(title)}"`)
      .replace(/<meta property="og:description" content="[^"]*"/, () => `<meta property="og:description" content="${escHtml(desc)}"`)
      .replace(/<meta property="og:image" content="[^"]*"/, () => `<meta property="og:image" content="${escHtml(img)}"`)
      .replace(/<meta property="og:url" content="[^"]*"/, () => `<meta property="og:url" content="${escHtml(SITE + "/@" + card.slug)}"`)
      .replace("window.__CARD__ = null", () => "window.__CARD__ = " + JSON.stringify(card).replace(/</g, "\\u003c"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(html);
  };

  // 名片作品圖：揪咖登入才能傳，前端先縮到 1200px 再送（data URL），最大 3MB
  const IMG_MAX = 3 * 1024 * 1024;
  const uploadWorkImage = (req, res) => {
    if (!deps.lmuUser(req)) {
      deps.sendJson(res, 401, { error: "先登入" });
      return;
    }
    if (deps.rateLimited(req)) {
      deps.sendJson(res, 429, { error: "傳太快了，休息一下再試" });
      return;
    }
    let body = "";
    let tooLarge = false;
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > IMG_MAX * 1.4) {
        tooLarge = true;
        req.destroy();
      }
    });
    req.on("close", () => {
      if (tooLarge) deps.sendJson(res, 413, { error: "圖片太大了，換一張" });
    });
    req.on("end", () => {
      if (tooLarge) return;
      let parsed = {};
      try {
        parsed = JSON.parse(body);
      } catch (err) {
        deps.sendJson(res, 400, { error: "格式不對" });
        return;
      }
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(parsed.data || ""));
      const buf = m ? Buffer.from(m[2], "base64") : null;
      if (!buf || !buf.length || buf.length > IMG_MAX) {
        deps.sendJson(res, 400, { error: "圖片格式不對或太大，換一張" });
        return;
      }
      const ext = m[1] === "png" ? "png" : m[1] === "webp" ? "webp" : "jpg";
      const id = "kw_" + crypto.randomBytes(10).toString("hex") + "." + ext;
      fs.writeFile(path.join(deps.uploadsDir, id), buf, (err) => {
        if (err) deps.sendJson(res, 500, { error: "存檔失敗，再試一次" });
        else deps.sendJson(res, 200, { image: "/kaka-img/" + id });
      });
    });
  };

  const IMG_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
  const sendWorkImage = (res, file) => {
    const full = path.join(deps.uploadsDir, file);
    if (!fs.existsSync(full)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": IMG_TYPES[file.split(".").pop()], "Cache-Control": "public, max-age=31536000, immutable" });
    fs.createReadStream(full).pipe(res);
  };

  /* ---------- 交換名片（src/kaka-links.js） ---------- */
  const memberBySlug = (members, slug) => {
    const want = String(slug || "").toLowerCase();
    return Object.values(members).find((m) => m && m.slug && m.slug.toLowerCase() === want) || null;
  };

  // 看名片：登入者是本人或交換過，才多給 LINE
  const sendCardJson = (req, res, slug) => {
    const members = deps.readMembers();
    const owner = memberBySlug(members, slug);
    const card = owner ? cardView(owner, deps.readSignups(), deps.readEvents()) : null;
    if (!card) {
      deps.sendJson(res, 404, { error: "not found" });
      return;
    }
    const viewer = deps.lmuUser(req);
    const isMe = Boolean(viewer && viewer.sub === owner.sub);
    const connected = Boolean(viewer && !isMe && links.isConnected(deps.readLinks(), viewer.sub, owner.sub));
    const extra = isMe || connected ? { lineUrl: links.lineUrl(owner.lineId) } : {};
    deps.sendJson(res, 200, { card: { ...card, ...extra }, isMe, connected, loggedIn: Boolean(viewer) });
  };

  const exchange = (req, res, slug) => {
    const viewer = deps.lmuUser(req);
    if (!viewer) {
      deps.sendJson(res, 401, { error: "先成為揪咖才能交換名片", needLogin: true });
      return;
    }
    const members = deps.readMembers();
    const owner = memberBySlug(members, slug);
    if (!owner || owner.cardPublic === false) {
      deps.sendJson(res, 404, { error: "找不到這張名片" });
      return;
    }
    if (owner.sub === viewer.sub) {
      deps.sendJson(res, 400, { error: "這是你自己的名片" });
      return;
    }
    const current = deps.readLinks();
    const met = links.metEvent(viewer.sub, owner.sub, deps.readSignups(), deps.readEvents());
    const next = links.connect(current, viewer.sub, owner.sub, new Date().toISOString(), met);
    const done = () => deps.sendJson(res, 200, { ok: true, lineUrl: links.lineUrl(owner.lineId) });
    if (next === current) {
      done();
      return;
    }
    deps.writeLinks(next, (err) => (err ? deps.sendJson(res, 500, { error: "存檔失敗，再試一次" }) : done()));
  };

  const myList = (req, res) => {
    const viewer = deps.lmuUser(req);
    if (!viewer) {
      deps.sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    deps.sendJson(res, 200, { kakas: links.myKakas(viewer.sub, deps.readLinks(), deps.readMembers(), deps.readEvents()) });
  };

  const removeOne = (req, res, slug) => {
    const viewer = deps.lmuUser(req);
    if (!viewer) {
      deps.sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const other = memberBySlug(deps.readMembers(), slug);
    if (!other) {
      deps.sendJson(res, 404, { error: "not found" });
      return;
    }
    deps.writeLinks(links.disconnect(deps.readLinks(), viewer.sub, other.sub), (err) =>
      err ? deps.sendJson(res, 500, { error: "存檔失敗" }) : deps.sendJson(res, 200, { ok: true })
    );
  };

  /** 處理了就回 true。 */
  return (req, res, pathname) => {
    if (req.method === "POST" && pathname === "/api/me/work-image") {
      uploadWorkImage(req, res);
      return true;
    }
    const ex = pathname.match(/^\/api\/kaka\/([A-Za-z0-9_-]{2,30})\/exchange$/);
    if (req.method === "POST" && ex) {
      exchange(req, res, ex[1]);
      return true;
    }
    const rm = pathname.match(/^\/api\/me\/kakas\/([A-Za-z0-9_-]{2,30})$/);
    if (req.method === "DELETE" && rm) {
      removeOne(req, res, rm[1]);
      return true;
    }
    if (req.method === "GET" && pathname === "/api/me/kakas") {
      myList(req, res);
      return true;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return false;
    const img = pathname.match(/^\/kaka-img\/(kw_[a-f0-9]{20}\.(?:jpg|png|webp))$/);
    if (img) {
      sendWorkImage(res, img[1]);
      return true;
    }
    const page = pathname.match(SLUG_PATH_RE);
    if (page) {
      sendCardPage(res, page[1]);
      return true;
    }
    const api = pathname.match(/^\/api\/kaka\/([A-Za-z0-9_-]{2,30})$/);
    if (api) {
      sendCardJson(req, res, api[1]);
      return true;
    }
    if (pathname === "/api/kaka-stats") {
      deps.sendJson(res, 200, kakaStats(deps.readMembers(), deps.readEvents()));
      return true;
    }
    if (pathname === "/vendor/qrcode.js") {
      if (!fs.existsSync(QR_LIB)) {
        res.writeHead(404).end();
        return true;
      }
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      fs.createReadStream(QR_LIB).pipe(res);
      return true;
    }
    return false;
  };
}

module.exports = { createKakaRoutes };
