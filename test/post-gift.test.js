const test = require("node:test");
const assert = require("node:assert");
const { cleanGift, withoutGift, createGiftRoute } = require("../src/post-gift");

const POSTS = [
  { slug: "dwell", published: true, title: "停留", md: "內文", giftTitle: "檢查表", giftMd: "- 第一條" },
  { slug: "plain", published: true, title: "沒禮物", md: "內文", giftTitle: "", giftMd: "" },
  { slug: "draft", published: false, title: "草稿", md: "內文", giftTitle: "x", giftMd: "y" },
];

const fakeRes = () => {
  const r = { code: 0, body: null };
  return r;
};
const sendJson = (r, code, body) => Object.assign(r, { code, body });
const route = (user) => createGiftRoute({ readPosts: () => POSTS, getUser: () => user, sendJson });

test("禮物要有標題也有內容才算；太長的截掉", () => {
  assert.deepStrictEqual(cleanGift({ giftTitle: "  檢查表 ", giftMd: "- a" }), { giftTitle: "檢查表", giftMd: "- a" });
  assert.deepStrictEqual(cleanGift({ giftTitle: "只有標題", giftMd: "  " }), { giftTitle: "", giftMd: "" });
  assert.deepStrictEqual(cleanGift({}), { giftTitle: "", giftMd: "" });
  assert.strictEqual(cleanGift({ giftTitle: "x".repeat(99), giftMd: "y" }).giftTitle.length, 60);
});

test("給大家看的文章不帶禮物內容，只留標題", () => {
  const pub = withoutGift(POSTS[0]);
  assert.strictEqual(pub.giftMd, undefined);
  assert.strictEqual(pub.giftTitle, "檢查表");
  assert.strictEqual(JSON.stringify(pub).includes("第一條"), false);
});

test("公開的只有目錄（禮物裡的標題），沒有內文", () => {
  const pub = withoutGift({ slug: "x", giftTitle: "入門包", giftMd: "## 01｜六個指標\n說明文字\n### 小標不算\n## 02｜檢查表\n- 秘密那條" });
  assert.deepStrictEqual(pub.giftOutline, ["01｜六個指標", "02｜檢查表"]);
  assert.strictEqual(JSON.stringify(pub).includes("秘密那條"), false);
  assert.strictEqual(JSON.stringify(pub).includes("說明文字"), false);
  assert.deepStrictEqual(withoutGift({ slug: "y" }).giftOutline, []);
});

test("沒登入：401 要登入，拿不到內容", () => {
  const res = fakeRes();
  assert.strictEqual(route(null)({ method: "GET" }, res, "/api/posts/dwell/gift"), true);
  assert.strictEqual(res.code, 401);
  assert.strictEqual(res.body.needLogin, true);
  assert.strictEqual(JSON.stringify(res.body).includes("第一條"), false);
});

test("登入會員：領得到", () => {
  const res = fakeRes();
  route({ sub: "u_1" })({ method: "GET" }, res, "/api/posts/dwell/gift");
  assert.deepStrictEqual([res.code, res.body], [200, { title: "檢查表", md: "- 第一條" }]);
});

test("沒禮物、草稿、不存在的文章都是 404；別的路徑不接", () => {
  for (const slug of ["plain", "draft", "nope"]) {
    const res = fakeRes();
    route({ sub: "u_1" })({ method: "GET" }, res, `/api/posts/${slug}/gift`);
    assert.strictEqual(res.code, 404, slug);
  }
  assert.strictEqual(route(null)({ method: "GET" }, fakeRes(), "/api/posts"), false);
  assert.strictEqual(route(null)({ method: "POST" }, fakeRes(), "/api/posts/dwell/gift"), false);
});
