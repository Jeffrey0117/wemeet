const test = require("node:test");
const assert = require("node:assert");
const x = require("../src/kaka-links");

const members = {
  a: { sub: "a", nickname: "小明", slug: "ming", lineId: "ming123", job: "工程師" },
  b: { sub: "b", nickname: "阿華", slug: "hua", lineId: "@hua_shop" },
  c: { sub: "c", nickname: "隱藏", slug: "hide", cardPublic: false },
};
const events = [{ id: "e1", date: "2026-11-20", title: "讀書會" }, { id: "e2", date: "2026-12-20", title: "英文" }];
const signups = [
  { eventId: "e1", memberSub: "a" },
  { eventId: "e1", memberSub: "b" },
  { eventId: "e2", memberSub: "a" },
  { eventId: "e2", memberSub: "b" },
];

test("LINE ID 清理與加好友連結", () => {
  assert.strictEqual(x.cleanLineId(" LINE ID: ming123 "), "ming123");
  assert.strictEqual(x.cleanLineId("<script>"), "");
  assert.strictEqual(x.lineUrl("ming123"), "https://line.me/ti/p/~ming123");
  assert.strictEqual(x.lineUrl("@hua_shop"), "https://line.me/R/ti/p/%40hua_shop");
});

test("交換：雙向、不重複、不能跟自己", () => {
  let links = x.connect([], "a", "b", "2026-11-20T12:00:00Z", "e1");
  links = x.connect(links, "b", "a", "2026-11-21T12:00:00Z", "");
  links = x.connect(links, "a", "a", "2026-11-21T12:00:00Z", "");
  assert.strictEqual(links.length, 1);
  assert.ok(x.isConnected(links, "b", "a"));
  assert.strictEqual(x.disconnect(links, "b", "a").length, 0);
});

test("在哪認識：兩人都去過、已經辦過、最近的那場", () => {
  assert.strictEqual(x.metEvent("a", "b", signups, events, "2026-12-01"), "e1");
  assert.strictEqual(x.metEvent("a", "c", signups, events, "2026-12-01"), "");
});

test("我的揪咖：帶 LINE、在哪認識；名片關掉的人不列", () => {
  let links = x.connect([], "a", "b", "2026-11-20T12:00:00Z", "e1");
  links = x.connect(links, "c", "a", "2026-11-21T12:00:00Z", "");
  const list = x.myKakas("a", links, members, events);
  assert.deepStrictEqual(list.map((k) => [k.slug, k.met]), [["hua", "11/20 讀書會"]]);
  assert.ok(list[0].lineUrl.includes("hua_shop"));
});

test("鈴鐺：被交換的人收到通知；小聚隔天才出現『認識了幾位』", () => {
  const links = x.connect([], "a", "b", "2026-11-20T12:00:00Z", "e1");
  const before = x.kakaNotices("b", links, members, events, "2026-11-20");
  assert.deepStrictEqual(before.map((n) => n.title), ["有人跟你交換了名片"]);
  const after = x.kakaNotices("a", links, members, events, "2026-11-21");
  assert.deepStrictEqual(after.map((n) => n.title), ["這場你認識了 1 位揪咖"]);
});
