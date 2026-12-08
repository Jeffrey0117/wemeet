const test = require("node:test");
const assert = require("node:assert");
const { SURVEY, cleanAnswers, normHandle, isThreadsPost, teaState, createTeaRoutes } = require("../src/tea");

const fullAnswers = Object.fromEntries(SURVEY.map((q) => [q.key, q.multi ? [q.options[0]] : q.options[0]]));

test("問卷：每題都要選、選項要在清單裡", () => {
  assert.ok(cleanAnswers(fullAnswers).answers);
  assert.match(cleanAnswers({ ...fullAnswers, budget: "一百萬" }).error, /願意花多少/);
  assert.match(cleanAnswers({ ...fullAnswers, use: [] }).error, /用 AI 在做什麼/);
});

test("Threads 帳號：@、網址、大小寫都收成同一個", () => {
  assert.strictEqual(normHandle("@Ming.Lee"), "ming.lee");
  assert.strictEqual(normHandle("https://www.threads.com/@ming_1"), "ming_1");
  assert.strictEqual(normHandle("有空白 的"), "");
});

test("貼文網址只收 Threads 貼文", () => {
  assert.ok(isThreadsPost("https://www.threads.com/@ming/post/DAbc123"));
  assert.ok(isThreadsPost("https://threads.net/@ming/post/DAbc123?xmt=1"));
  assert.ok(!isThreadsPost("https://www.threads.com/@ming"));
  assert.ok(!isThreadsPost("https://evil.com/@ming/post/x"));
});

test("狀態：沒開 off、還有 open、拿滿 soldout（只算拿到號碼的）", () => {
  assert.strictEqual(teaState({ active: false }, []).status, "off");
  assert.deepStrictEqual(teaState({ active: true, limit: 2 }, [{ no: 1 }, {}]), { status: "open", left: 1 });
  assert.strictEqual(teaState({ active: true, limit: 2 }, [{ no: 1 }, { no: 2 }]).status, "soldout");
  const cfg = { active: true, limit: 5, endsAt: "2026-12-08T18:00:00+08:00" };
  assert.strictEqual(teaState(cfg, [], Date.parse("2026-12-08T17:59:00+08:00")).status, "open");
  assert.strictEqual(teaState(cfg, [], Date.parse("2026-12-08T18:01:00+08:00")).status, "off");
});

// 用假的 req/res 跑一遍完整流程
const setup = (cfg) => {
  let stored = [];
  const sent = [];
  const msgs = [];
  let n = 0;
  const route = createTeaRoutes({
    readCfg: () => cfg,
    readClaims: () => stored,
    writeClaims: (next, cb) => { stored = next; cb(); },
    sendJson: (res, code, obj) => sent.push({ code, obj }),
    readJsonBody: (req, res, cb) => cb(req.body),
    requireAdmin: () => true,
    rateLimited: () => false,
    notify: (m) => msgs.push(m),
    newId: () => "id" + String(++n).padStart(8, "0"),
  });
  const call = (method, path, body) => { route({ method, body }, {}, path); return sent[sent.length - 1]; };
  return { call, msgs, stored: () => stored };
};

test("完整流程：填問卷 → 貼貼文 → 拿號碼，通知兩次；同帳號不重複", () => {
  const t = setup({ active: true, limit: 1, area: "台中西區", place: "路易莎 秘密門市 B1 會議室" });
  assert.strictEqual(t.call("GET", "/api/tea").obj.config.place, undefined);
  const a = t.call("POST", "/api/tea/claim", { name: "小明", handle: "@ming", answers: fullAnswers });
  assert.strictEqual(a.code, 200);
  const id = a.obj.claim.id;
  assert.strictEqual(t.call("POST", "/api/tea/claim", { name: "小明", handle: "ming", answers: fullAnswers }).obj.claim.id, id);
  const r = t.call("POST", `/api/tea/claim/${id}/post`, {});
  assert.strictEqual(r.obj.claim.no, 1);
  assert.strictEqual(a.obj.claim.place, undefined);
  assert.match(r.obj.claim.place, /秘密門市/);
  assert.strictEqual(t.msgs.length, 2);
  assert.match(t.msgs[1], /今天第 1 杯/);
  // 滿了：新的人不能再填
  assert.strictEqual(t.call("POST", "/api/tea/claim", { name: "阿華", handle: "hua", answers: fullAnswers }).code, 409);
  assert.strictEqual(t.call("GET", "/api/tea").obj.status, "soldout");
});

test("有設通關碼：沒碼、錯碼都不收；對外不露碼", () => {
  const t = setup({ active: true, limit: 5, code: "4321" });
  assert.strictEqual(t.call("GET", "/api/tea").obj.config.code, undefined);
  assert.strictEqual(t.call("GET", "/api/tea").obj.config.needCode, true);
  assert.strictEqual(t.call("POST", "/api/tea/code", { code: "1111" }).code, 403);
  assert.strictEqual(t.call("POST", "/api/tea/code", { code: "4321" }).code, 200);
  assert.strictEqual(t.call("POST", "/api/tea/claim", { handle: "ming", answers: fullAnswers }).code, 403);
  assert.strictEqual(t.call("POST", "/api/tea/claim", { code: "1111", handle: "ming", answers: fullAnswers }).code, 403);
  assert.strictEqual(t.call("POST", "/api/tea/claim", { code: "4321", handle: "ming", answers: fullAnswers }).code, 200);
  assert.strictEqual(t.call("POST", "/api/tea/claim", { code: "4321", answers: fullAnswers }).code, 200);
});

test("沒設上限：一直開著", () => {
  assert.deepStrictEqual(teaState({ active: true }, [{ no: 1 }, { no: 2 }]), { status: "open", left: null });
});

test("活動沒開：不收問卷", () => {
  const t = setup({ active: false });
  assert.strictEqual(t.call("POST", "/api/tea/claim", { name: "小明", handle: "ming", answers: fullAnswers }).code, 409);
});
