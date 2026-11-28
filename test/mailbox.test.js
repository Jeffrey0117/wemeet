const test = require("node:test");
const assert = require("node:assert");
const { validateSubmission, publicView, applyUpdate, newEntry, createRateLimiter, createMailbox } = require("../src/mailbox");

const LETTER = "一個人去小聚到底會不會很尷尬，我一直想去但不敢";
const WHO = { ip: "1.2.3.4", ua: "Mozilla/5.0", user: { sub: "u_1", email: "a@example.com", name: "小明" } };

test("一句話的短稿擋下、隱藏欄位有填當機器人", () => {
  assert.strictEqual(validateSubmission({ q: "嗨" }).ok, false);
  assert.strictEqual(validateSubmission({ q: "一個人去會尷尬嗎？" }).ok, false);
  assert.strictEqual(validateSubmission({ q: LETTER, website: "x" }).spam, true);
  const v = validateSubmission({ q: "  " + LETTER + "  ", nick: "小明小明小明小明小明小明小明" });
  assert.deepStrictEqual([v.ok, v.q, v.nick.length], [true, LETTER, 12]);
});

test("新的一篇預設不公開，記下會員、IP、瀏覽器", () => {
  const e = newEntry({ q: LETTER, nick: "" }, "2026-11-28T00:00:00.000Z", WHO);
  assert.strictEqual(e.published, false);
  assert.match(e.id, /^[a-f0-9]{12}$/);
  assert.deepStrictEqual([e.memberSub, e.memberEmail, e.memberName, e.ip, e.ua], ["u_1", "a@example.com", "小明", "1.2.3.4", "Mozilla/5.0"]);
});

test("沒回應的不能公開；回應後才公開", () => {
  const e = newEntry({ q: LETTER, nick: "" }, "t0", WHO);
  assert.strictEqual(applyUpdate(e, { published: true }, "t1").published, false);
  const answered = applyUpdate(e, { answer: "不會喔", published: true }, "t1");
  assert.deepStrictEqual([answered.published, answered.answeredAt], [true, "t1"]);
  assert.strictEqual(applyUpdate(answered, { published: false }, "t2").answeredAt, "t1");
});

test("首頁只看得到已回應又公開的，不洩漏 IP、email、會員 ID", () => {
  const base = newEntry({ q: LETTER, nick: "" }, "t0", WHO);
  const items = [
    base,
    { ...base, id: "a", answer: "答", published: true, answeredAt: "2026-11-02" },
    { ...base, id: "b", answer: "答", published: false, answeredAt: "2026-11-03" },
    { ...base, id: "c", nick: "阿傑", answer: "答", published: true, answeredAt: "2026-11-05" },
  ];
  const out = publicView(items);
  assert.deepStrictEqual(out.map((x) => x.id), ["c", "a"]);
  assert.strictEqual(out[1].nick, "匿名");
  const json = JSON.stringify(out);
  ["1.2.3.4", "a@example.com", "u_1", "Mozilla"].forEach((secret) => assert.ok(!json.includes(secret), secret));
});

test("同一個 key 收下兩篇後擋住，時間過了放行", () => {
  const rl = createRateLimiter(2, 1000);
  rl.hit("x", 0);
  assert.strictEqual(rl.isLimited("x", 10), false);
  rl.hit("x", 10);
  assert.strictEqual(rl.isLimited("x", 20), true);
  assert.strictEqual(rl.isLimited("x", 2000), false);
});

const harness = (user) => {
  let store = [];
  const sent = [];
  const mb = createMailbox({
    filePath: "x",
    readJsonFile: () => store,
    writeJsonAtomic: (_p, v, cb) => { store = v; cb(); },
    readJsonBody: (req, _res, cb) => cb(req.body),
    sendJson: (_res, code, obj) => sent.push({ code, obj }),
    clientIp: () => "9.9.9.9",
    getUser: () => user,
  });
  return { mb, sent, store: () => store };
};

test("沒登入不能投稿", () => {
  const h = harness(null);
  h.mb.handlePublic({ method: "POST", body: { q: LETTER }, headers: {} }, {}, "/api/mailbox");
  assert.deepStrictEqual([h.sent[0].code, h.sent[0].obj.needLogin, h.store().length], [401, true, 0]);
});

test("會員投稿寫進檔案（含 IP），後台回應公開後前台看得到", () => {
  const h = harness({ sub: "u_9", email: "b@example.com", name: "阿哲" });
  h.mb.handlePublic({ method: "POST", body: { q: "嗨" }, headers: {} }, {}, "/api/mailbox"); // 太短，不扣次數
  h.mb.handlePublic({ method: "POST", body: { q: LETTER, nick: "" }, headers: { "user-agent": "UA" } }, {}, "/api/mailbox");
  assert.strictEqual(h.store().length, 1);
  assert.deepStrictEqual([h.store()[0].memberSub, h.store()[0].ip], ["u_9", "9.9.9.9"]);
  const id = h.store()[0].id;
  h.mb.handleAdmin({ method: "PATCH", body: { answer: "不會", published: true } }, {}, "/api/admin/mailbox/" + id);
  h.mb.handleAdmin({ method: "GET" }, {}, "/api/admin/mailbox");
  assert.strictEqual(h.sent[h.sent.length - 1].obj.items[0].ip, "9.9.9.9"); // 後台看得到 IP
  h.mb.handlePublic({ method: "GET" }, {}, "/api/mailbox");
  const last = h.sent[h.sent.length - 1].obj.items;
  assert.deepStrictEqual(last.map((x) => [x.q, x.answer]), [[LETTER, "不會"]]);
});
