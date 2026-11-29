// 文章的「登入會員就能領」：禮物內容只放在伺服器，登入會員來拿才給，不會跟著文章頁一起送出去。
const MAX_GIFT_TITLE = 60;
const MAX_GIFT_MD = 20000;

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

// 公開的文章資料：拿掉禮物內容，只留標題和目錄（前端用來顯示「登入就能領」）
const withoutGift = ({ giftMd, ...rest }) => ({ ...rest, giftOutline: outlineOf(giftMd) });

// GET /api/posts/{slug}/gift
const createGiftRoute = ({ readPosts, getUser, sendJson }) => (req, res, pathname) => {
  const m = pathname.match(/^\/api\/posts\/([a-z0-9-]{1,80})\/gift$/);
  if (!m || req.method !== "GET") return false;
  const post = readPosts().find((p) => p.slug === m[1] && p.published);
  if (!post || !post.giftTitle || !post.giftMd) {
    sendJson(res, 404, { error: "這篇沒有可以領的東西" });
    return true;
  }
  if (!getUser(req)) {
    sendJson(res, 401, { error: "登入會員就能領", needLogin: true });
    return true;
  }
  sendJson(res, 200, { title: post.giftTitle, md: post.giftMd });
  return true;
};

module.exports = { cleanGift, withoutGift, createGiftRoute };
