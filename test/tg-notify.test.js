const test = require("node:test");
const assert = require("node:assert");
const { signupMessage, changeMessage, countFor, createTgNotifier } = require("../src/tg-notify");

const event = {
  title: "Builder × AI 小聚 #001",
  date: "2026-12-06",
  time: "18:00–20:00",
  asks: [{ label: "你的稱號" }, { label: "你最近在做什麼？" }],
};
const entry = { name: "小明", contact: "@ming", picks: ["我想分享 5 分鐘"], answers: ["明明", "用 AI 做記帳"], waitlisted: false };

test("報名通知：場次、名字、聯絡、勾選、每題回答、目前人數", () => {
  const msg = signupMessage(event, entry, { count: 3, waitlist: 1 });
  assert.match(msg, /新報名｜Builder × AI 小聚 #001/);
  assert.match(msg, /小明（@ming）/);
  assert.match(msg, /我想分享 5 分鐘/);
  assert.match(msg, /你最近在做什麼？\n用 AI 做記帳/);
  assert.match(msg, /目前 3 人，候補 1 人/);
});

test("進候補的人會標出來；沒候補就不寫候補", () => {
  assert.match(signupMessage(event, { ...entry, waitlisted: true }, { count: 15, waitlist: 1 }), /（候補）/);
  assert.doesNotMatch(signupMessage(event, entry, { count: 2, waitlist: 0 }), /候補/);
});

test("刪單/標記付款：寫出誰、哪場、做了什麼、現在幾人", () => {
  const msg = changeMessage("🗑 刪除報名", event, entry, { count: 2, waitlist: 0 });
  assert.match(msg, /🗑 刪除報名｜Builder × AI 小聚 #001/);
  assert.match(msg, /小明（@ming）/);
  assert.match(msg, /目前 2 人/);
});

test("countFor：只算這一場、候補分開算", () => {
  const rows = [{ eventId: "a" }, { eventId: "a", waitlisted: true }, { eventId: "b" }, { eventId: "a" }];
  assert.deepStrictEqual(countFor(rows, "a"), { count: 2, waitlist: 1 });
});

test("沒設 token 或 chat id：不送、不出錯", async () => {
  let called = false;
  const notify = createTgNotifier({ token: "", chatId: "1", fetchImpl: () => { called = true; } });
  await notify("hi");
  assert.strictEqual(called, false);
});

test("有設：打 Telegram sendMessage，送失敗也不丟錯", async () => {
  const calls = [];
  const notify = createTgNotifier({
    token: "T",
    chatId: "42",
    base: "https://proxy.example",
    fetchImpl: async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); throw new Error("down"); },
  });
  await notify("hello");
  assert.strictEqual(calls[0].url, "https://proxy.example/botT/sendMessage");
  assert.deepStrictEqual(calls[0].body, { chat_id: "42", text: "hello", disable_web_page_preview: true });
});
