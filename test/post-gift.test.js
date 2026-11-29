const test = require("node:test");
const assert = require("node:assert");
const { cleanGift, withoutGift, addClaim, giftNotices, createGiftRoutes } = require("../src/post-gift");

const POSTS = [
  { slug: "dwell", published: true, title: "停留", md: "內文", giftTitle: "檢查表", giftMd: "## 01｜第一章\n- 第一條" },
  { slug: "plain", published: true, title: "沒禮物", md: "內文", giftTitle: "", giftMd: "" },
  { slug: "draft", published: false, title: "草稿", md: "內文", giftTitle: "x", giftMd: "y" },
];

const sendJson = (r, code, body) => Object.assign(r, { code, body });
const setup = (user, claims = []) => {
  const store = { claims, writes: 0, sent: null };
  const route = createGiftRoutes({
    readPosts: () => POSTS,
    readClaims: () => store.claims,
    writeClaims: (next, cb) => {
      store.claims = next;
      store.writes += 1;
      cb(null);
    },
    getUser: () => user,
    sendJson,
    giftFile: (slug) => (slug === "dwell" ? "/files/dwell.pdf" : null),
    sendDownload: (res, file, name) => {
      store.sent = { file, name };
      res.code = 200;
    },
    now: () => "2026-11-29T10:00:00.000Z",
  });
  return { route, store };
};
const call = (route, method, path) => {
  const res = { code: 0, body: null };
  const handled = route({ method }, res, path);
  return { handled, ...res };
};

test("禮物要有標題也有內容才算；太長的截掉", () => {
  assert.deepStrictEqual(cleanGift({ giftTitle: "  檢查表 ", giftMd: "- a" }), { giftTitle: "檢查表", giftMd: "- a" });
  assert.deepStrictEqual(cleanGift({ giftTitle: "只有標題", giftMd: "  " }), { giftTitle: "", giftMd: "" });
  assert.deepStrictEqual(cleanGift({}), { giftTitle: "", giftMd: "" });
  assert.strictEqual(cleanGift({ giftTitle: "x".repeat(99), giftMd: "y" }).giftTitle.length, 60);
});

test("公開的只有目錄（## 大標），沒有內文", () => {
  const pub = withoutGift({ slug: "x", giftTitle: "入門包", giftMd: "## 01｜六個指標\n說明文字\n### 小標不算\n## 02｜檢查表\n- 秘密那條" });
  assert.deepStrictEqual(pub.giftOutline, ["01｜六個指標", "02｜檢查表"]);
  assert.strictEqual(JSON.stringify(pub).includes("秘密那條"), false);
  assert.strictEqual(JSON.stringify(pub).includes("說明文字"), false);
  assert.deepStrictEqual(withoutGift({ slug: "y" }).giftOutline, []);
});

test("沒登入領：401，拿不到內容，也沒記任何東西", () => {
  const { route, store } = setup(null);
  const r = call(route, "POST", "/api/posts/dwell/gift");
  assert.deepStrictEqual([r.handled, r.code, r.body.needLogin], [true, 401, true]);
  assert.strictEqual(JSON.stringify(r.body).includes("第一條"), false);
  assert.strictEqual(store.writes, 0);
});

test("會員領取：寄進信箱，頁面上不給內容；再領一次不重複寄", () => {
  const { route, store } = setup({ sub: "u_1" });
  const r = call(route, "POST", "/api/posts/dwell/gift");
  assert.deepStrictEqual([r.code, r.body], [200, { title: "檢查表", mailed: true }]);
  assert.deepStrictEqual(store.claims, [{ sub: "u_1", slug: "dwell", title: "檢查表", claimedAt: "2026-11-29T10:00:00.000Z" }]);
  call(route, "POST", "/api/posts/dwell/gift");
  assert.strictEqual(store.claims.length, 1);
  assert.strictEqual(store.writes, 1);
});

test("我的信箱：只看到自己領的；沒登入 401", () => {
  const claims = [
    { sub: "u_1", slug: "dwell", title: "檢查表", claimedAt: "t1" },
    { sub: "u_2", slug: "dwell", title: "檢查表", claimedAt: "t2" },
  ];
  const mine = call(setup({ sub: "u_1" }, claims).route, "GET", "/api/me/gifts");
  assert.deepStrictEqual(mine.body.gifts, [{ slug: "dwell", title: "檢查表", claimedAt: "t1", ready: true }]);
  assert.strictEqual(call(setup(null, claims).route, "GET", "/api/me/gifts").code, 401);
});

test("下載：領過的會員才拿得到檔案", () => {
  const claims = [{ sub: "u_1", slug: "dwell", title: "檢查表", claimedAt: "t1" }];
  const ok = setup({ sub: "u_1" }, claims);
  assert.strictEqual(call(ok.route, "GET", "/api/me/gifts/dwell/download").code, 200);
  assert.deepStrictEqual(ok.store.sent, { file: "/files/dwell.pdf", name: "檢查表" });

  const stranger = setup({ sub: "u_2" }, claims);
  assert.strictEqual(call(stranger.route, "GET", "/api/me/gifts/dwell/download").code, 404);
  assert.strictEqual(stranger.store.sent, null);
  assert.strictEqual(call(setup(null, claims).route, "GET", "/api/me/gifts/dwell/download").code, 401);
});

test("鈴鐺通知：領一份一則，連到信箱", () => {
  const claims = addClaim([], { sub: "u_1", slug: "dwell", title: "檢查表" }, "t1");
  const [n] = giftNotices(claims, "u_1");
  assert.deepStrictEqual([n.title, n.href, n.createdAt], ["你領的東西寄到了", "/me#inbox", "t1"]);
  assert.match(n.body, /檢查表/);
  assert.deepStrictEqual(giftNotices(claims, "u_2"), []);
});

test("沒禮物、草稿、不存在的文章都是 404；別的路徑不接", () => {
  for (const slug of ["plain", "draft", "nope"]) {
    assert.strictEqual(call(setup({ sub: "u_1" }).route, "POST", `/api/posts/${slug}/gift`).code, 404, slug);
  }
  assert.strictEqual(call(setup(null).route, "GET", "/api/posts").handled, false);
  assert.strictEqual(call(setup(null).route, "GET", "/api/posts/dwell/gift").handled, false);
});
