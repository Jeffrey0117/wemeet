const test = require("node:test");
const assert = require("node:assert");
const { validateSubmission, publicView, applyUpdate, newEntry, createRateLimiter, createMailbox } = require("../src/mailbox");

test("太短的問題擋下、隱藏欄位有填當機器人", () => {
  assert.strictEqual(validateSubmission({ q: "嗨" }).ok, false);
  assert.strictEqual(validateSubmission({ q: "一個人去會尷尬嗎", website: "x" }).spam, true);
  const v = validateSubmission({ q: "  一個人去會尷尬嗎  ", nick: "小明小明小明小明小明小明小明" });
  assert.deepStrictEqual([v.ok, v.q, v.nick.length], [true, "一個人去會尷尬嗎", 12]);
});

test("新的一封預設不公開，不存原始 IP", () => {
  const e = newEntry({ q: "問題問題", nick: "" }, "2026-11-28T00:00:00.000Z", "1.2.3.4");
  assert.strictEqual(e.published, false);
  assert.match(e.id, /^[a-f0-9]{12}$/);
  assert.ok(!JSON.stringify(e).includes("1.2.3.4"));
});

test("沒回覆的不能公開；回覆後才公開", () => {
  const e = newEntry({ q: "問題問題", nick: "" }, "t0", "ip");
  assert.strictEqual(applyUpdate(e, { published: true }, "t1").published, false);
  const answered = applyUpdate(e, { answer: "不會喔", published: true }, "t1");
  assert.deepStrictEqual([answered.published, answered.answeredAt], [true, "t1"]);
  assert.strictEqual(applyUpdate(answered, { published: false }, "t2").answeredAt, "t1");
});

test("首頁只看得到已回覆又公開的，沒暱稱顯示匿名，不帶 ipHash", () => {
  const base = newEntry({ q: "問題問題", nick: "" }, "t0", "ip");
  const items = [
    base,
    { ...base, id: "a", answer: "答", published: true, answeredAt: "2026-11-02" },
    { ...base, id: "b", answer: "答", published: false, answeredAt: "2026-11-03" },
    { ...base, id: "c", nick: "阿傑", answer: "答", published: true, answeredAt: "2026-11-05" },
  ];
  const out = publicView(items);
  assert.deepStrictEqual(out.map((x) => x.id), ["c", "a"]);
  assert.strictEqual(out[1].nick, "匿名");
  assert.ok(!("ipHash" in out[0]));
});

test("同一個 IP 收下兩封後擋住，時間過了放行", () => {
  const rl = createRateLimiter(2, 1000);
  rl.hit("x", 0);
  assert.strictEqual(rl.isLimited("x", 10), false);
  rl.hit("x", 10);
  assert.strictEqual(rl.isLimited("x", 20), true);
  assert.strictEqual(rl.isLimited("x", 2000), false);
});

test("投信寫進檔案，後台回覆公開後前台看得到", async () => {
  let store = [];
  const sent = [];
  const mb = createMailbox({
    filePath: "x",
    readJsonFile: () => store,
    writeJsonAtomic: (_p, v, cb) => { store = v; cb(); },
    readJsonBody: (req, _res, cb) => cb(req.body),
    sendJson: (_res, code, obj) => sent.push({ code, obj }),
    clientIp: () => "9.9.9.9",
  });
  mb.handlePublic({ method: "POST", body: { q: "嗨" } }, {}, "/api/mailbox"); // 太短，不扣次數
  mb.handlePublic({ method: "POST", body: { q: "會不會很尷尬", nick: "" } }, {}, "/api/mailbox");
  assert.strictEqual(store.length, 1);
  const id = store[0].id;
  mb.handleAdmin({ method: "PATCH", body: { answer: "不會", published: true } }, {}, "/api/admin/mailbox/" + id);
  mb.handlePublic({ method: "GET" }, {}, "/api/mailbox");
  const last = sent[sent.length - 1].obj.items;
  assert.deepStrictEqual(last.map((x) => [x.q, x.answer]), [["會不會很尷尬", "不會"]]);
});
