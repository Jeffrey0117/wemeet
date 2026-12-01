// 揪咖名片的網址：/@名字（頁面）、/api/kaka/{名字}（資料）、/api/kaka-stats（數字條）、
// /vendor/qrcode.js（名片上的 QR 碼，qrcode-generator，MIT）。
const fs = require("fs");
const path = require("path");
const { cardView, kakaStats } = require("./kaka");

const SITE = "https://wemeet.pipee.tw";
const SLUG_PATH_RE = /^\/@([A-Za-z0-9_-]{2,30})\/?$/;
const QR_LIB = path.join(__dirname, "..", "node_modules", "qrcode-generator", "qrcode.js");

const escHtml = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * @param {{ readMembers: () => object, readSignups: () => any[], readEvents: () => any[],
 *           sendJson: Function, publicDir: string, buildId: () => string }} deps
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

  /** 處理了就回 true。 */
  return (req, res, pathname) => {
    if (req.method !== "GET" && req.method !== "HEAD") return false;
    const page = pathname.match(SLUG_PATH_RE);
    if (page) {
      sendCardPage(res, page[1]);
      return true;
    }
    const api = pathname.match(/^\/api\/kaka\/([A-Za-z0-9_-]{2,30})$/);
    if (api) {
      const card = findCard(api[1]);
      if (card) deps.sendJson(res, 200, { card });
      else deps.sendJson(res, 404, { error: "not found" });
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
