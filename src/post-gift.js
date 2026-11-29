// 文章的「會員免費領」：禮物內容只放在伺服器。會員按領取 → 記一筆、寄到會員中心的信箱（站內），
// 之後在會員中心隨時打開看。
const MAX_GIFT_TITLE = 60;
const MAX_GIFT_MD = 20000;
const MAX_CLAIMS = 20000;

const EMPTY = { giftTitle: "", giftMd: "" };

// 後台存檔時用：標題跟內容都有才算有禮物
const cleanGift = (p) => {
  const giftTitle = String(p.giftTitle == null ? "" : p.giftTitle).trim().slice(0, MAX_GIFT_TITLE);
  const giftMd = String(p.giftMd == null ? "" : p.giftMd).slice(0, MAX_GIFT_MD);
  return giftTitle && giftMd.trim() ? { giftTitle, giftMd } : { ...EMPTY };
};

// 禮物的目錄：內容裡的 ## 大標，像課程大綱一樣先給人看
const outlineOf = (md) =>
  String(md || "")
    .split(/\r?\n/)
    .map((line) => line.trim().match(/^##\s+(.+)$/))
    .filter(Boolean)
    .map((m) => m[1].slice(0, 80))
    .slice(0, 12);

// 公開的文章資料：拿掉禮物內容，只留標題和目錄
const withoutGift = ({ giftMd, ...rest }) => ({ ...rest, giftOutline: outlineOf(giftMd) });

/* ---------- 領取紀錄（= 會員信箱裡的信） ---------- */

const addClaim = (claims, { sub, slug, title }, now) =>
  claims.some((c) => c.sub === sub && c.slug === slug)
    ? claims
    : [...claims, { sub, slug, title, claimedAt: now }].slice(-MAX_CLAIMS);

const claimsOf = (claims, sub) =>
  claims.filter((c) => c.sub === sub).sort((a, b) => String(b.claimedAt).localeCompare(String(a.claimedAt)));

// 鈴鐺通知：每領一份就一則
const giftNotices = (claims, sub) =>
  claimsOf(claims, sub).map((c) => ({
    id: "gf-" + c.slug,
    title: "你領的東西寄到了",
    body: `「${c.title}」放在會員中心的信箱，點這裡下載。`,
    href: "/me#inbox",
    createdAt: c.claimedAt,
    kind: "personal",
  }));

const giftOf = (posts, slug) => posts.find((p) => p.slug === slug && p.published && p.giftTitle && p.giftMd);

/* ---------- 路由 ----------
   POST /api/posts/{slug}/gift              會員領取：寄到信箱（不回傳內容，要去信箱下載）
   GET  /api/me/gifts                       我的信箱：領過的每一份
   GET  /api/me/gifts/{slug}/download       下載檔案：要登入、要領過 */
const createGiftRoutes = ({ readPosts, readClaims, writeClaims, getUser, sendJson, giftFile = () => null, sendDownload, now = () => new Date().toISOString() }) =>
  (req, res, pathname) => {
    const dl = pathname.match(/^\/api\/me\/gifts\/([a-z0-9-]{1,80})\/download$/);
    if (dl && req.method === "GET") {
      const user = getUser(req);
      if (!user) {
        sendJson(res, 401, { error: "unauthorized" });
        return true;
      }
      const mine = claimsOf(readClaims(), user.sub).find((c) => c.slug === dl[1]);
      const file = mine && giftFile(dl[1]);
      if (!file) {
        sendJson(res, 404, { error: mine ? "檔案還在準備，晚點再來" : "你還沒領這份" });
        return true;
      }
      sendDownload(res, file, mine.title);
      return true;
    }
    const m = pathname.match(/^\/api\/posts\/([a-z0-9-]{1,80})\/gift$/);
    if (m && req.method === "POST") {
      const post = giftOf(readPosts(), m[1]);
      if (!post) {
        sendJson(res, 404, { error: "這篇沒有可以領的東西" });
        return true;
      }
      const user = getUser(req);
      if (!user) {
        sendJson(res, 401, { error: "登入會員就能領", needLogin: true });
        return true;
      }
      const claims = readClaims();
      const next = addClaim(claims, { sub: user.sub, slug: post.slug, title: post.giftTitle }, now());
      const reply = () => sendJson(res, 200, { title: post.giftTitle, mailed: true });
      if (next === claims) reply();
      else writeClaims(next, (err) => (err ? sendJson(res, 500, { error: "沒寄出去，再試一次" }) : reply()));
      return true;
    }
    if (pathname === "/api/me/gifts" && req.method === "GET") {
      const user = getUser(req);
      if (!user) {
        sendJson(res, 401, { error: "unauthorized" });
        return true;
      }
      const posts = readPosts();
      const gifts = claimsOf(readClaims(), user.sub).map((c) => {
        const post = giftOf(posts, c.slug);
        return { slug: c.slug, title: post ? post.giftTitle : c.title, claimedAt: c.claimedAt, ready: Boolean(giftFile(c.slug)) };
      });
      sendJson(res, 200, { gifts });
      return true;
    }
    return false;
  };

module.exports = { cleanGift, withoutGift, outlineOf, addClaim, claimsOf, giftNotices, createGiftRoutes };
