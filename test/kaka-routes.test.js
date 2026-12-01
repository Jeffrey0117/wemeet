const test = require("node:test");
const assert = require("node:assert");
const { createKakaRoutes } = require("../src/kaka-routes");

// 不起 HTTP server：假的 req/res，登入者用 x-test-sub 頭模擬
const setup = () => {
  const state = {
    members: {
      a: { sub: "a", nickname: "小明", slug: "ming", lineId: "ming123" },
      b: { sub: "b", nickname: "阿華", slug: "hua", lineId: "hua456" },
      c: { sub: "c", nickname: "關掉的", slug: "off", cardPublic: false },
    },
    links: [],
  };
  const route = createKakaRoutes({
    readMembers: () => state.members,
    readSignups: () => [],
    readEvents: () => [],
    readLinks: () => state.links,
    writeLinks: (next, cb) => {
      state.links = next;
      cb(null);
    },
    sendJson: (res, code, body) => res.done(code, body),
    lmuUser: (req) => (req.headers["x-test-sub"] ? { sub: req.headers["x-test-sub"] } : null),
    rateLimited: () => false,
    publicDir: __dirname,
    buildId: () => "t",
    uploadsDir: __dirname,
  });
  const call = (method, pathname, sub) =>
    new Promise((resolve) => {
      const req = { method, headers: sub ? { "x-test-sub": sub } : {} };
      const res = { done: (code, body) => resolve({ code, body }) };
      const handled = route(req, res, pathname);
      if (!handled) resolve({ code: 0, body: null });
    });
  return { state, call };
};

test("沒交換前看不到 LINE；交換後雙方都看得到", async () => {
  const { call } = setup();
  const before = await call("GET", "/api/kaka/hua", "a");
  assert.strictEqual(before.body.connected, false);
  assert.ok(!("lineUrl" in before.body.card));
  const ex = await call("POST", "/api/kaka/hua/exchange", "a");
  assert.strictEqual(ex.code, 200);
  assert.ok(ex.body.lineUrl.includes("hua456"));
  const back = await call("GET", "/api/kaka/ming", "b");
  assert.strictEqual(back.body.connected, true, "雙向：對方看我也是已交換");
  assert.ok(back.body.card.lineUrl.includes("ming123"));
});

test("沒登入不能交換；不能跟自己、不能跟關掉名片的人", async () => {
  const { call, state } = setup();
  assert.strictEqual((await call("POST", "/api/kaka/hua/exchange")).code, 401);
  assert.strictEqual((await call("POST", "/api/kaka/ming/exchange", "a")).code, 400);
  assert.strictEqual((await call("POST", "/api/kaka/off/exchange", "a")).code, 404);
  assert.strictEqual(state.links.length, 0);
});

test("沒登入的人看名片：沒有 LINE", async () => {
  const { call } = setup();
  await call("POST", "/api/kaka/hua/exchange", "a");
  const anon = await call("GET", "/api/kaka/hua");
  assert.ok(!("lineUrl" in anon.body.card));
});

test("我的揪咖列表、刪除後 LINE 又看不到", async () => {
  const { call } = setup();
  await call("POST", "/api/kaka/hua/exchange", "a");
  const list = await call("GET", "/api/me/kakas", "a");
  assert.deepStrictEqual(list.body.kakas.map((k) => k.slug), ["hua"]);
  assert.strictEqual((await call("DELETE", "/api/me/kakas/hua", "a")).code, 200);
  const after = await call("GET", "/api/kaka/hua", "a");
  assert.ok(!("lineUrl" in after.body.card));
});
