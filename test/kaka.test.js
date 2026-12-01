const test = require("node:test");
const assert = require("node:assert");
const k = require("../src/kaka");

const members = {
  a: { sub: "a", nickname: "小明", slug: "ming", igHandle: "@ming", job: "工程師", city: "西屯", age: 30, contact: "line-a", email: "a@x.tw", createdAt: "2026-11-01T00:00:00Z" },
  b: { sub: "b", nickname: "阿華", slug: "hua", cardPublic: false, createdAt: "2026-11-02T00:00:00Z" },
  c: { sub: "c", nickname: "Cindy", createdAt: "2026-11-03T00:00:00Z" },
};
const events = [
  { id: "e1", date: "2026-11-20" },
  { id: "e2", date: "2026-12-20" },
  { id: "e3", date: "2026-10-01", status: "hidden" },
];
const signups = [
  { id: "s1", eventId: "e1", memberSub: "a", name: "小明" },
  { id: "s2", eventId: "e1", memberSub: "a", name: "小明" },
  { id: "s3", eventId: "e2", memberSub: "a", name: "小明" },
  { id: "s4", eventId: "e1", memberSub: "b", name: "阿華" },
  { id: "s5", eventId: "e1", name: "路人", waitlisted: false },
  { id: "s6", eventId: "e1", name: "候補", waitlisted: true },
];

test("網址：清理、格式、保留字", () => {
  assert.strictEqual(k.cleanSlug("@Jeff.Rey 117"), "jeff-rey-117");
  assert.ok(k.isValidSlug("ming"));
  assert.ok(!k.isValidSlug("a"));
  assert.ok(!k.isValidSlug("admin"));
  assert.ok(!k.isValidSlug("中文"));
});

test("網址被別人用了就不行，自己的可以", () => {
  assert.ok(!k.slugAvailable(members, "ming", "c"));
  assert.ok(k.slugAvailable(members, "ming", "a"));
  assert.ok(k.slugAvailable(members, "Cindy".toLowerCase(), "c"));
});

test("第一次取網址：IG 優先，撞名加數字，都沒有就亂數", () => {
  assert.strictEqual(k.pickSlug(members, { sub: "c", igHandle: "@ming", nickname: "" }), "ming-2");
  assert.strictEqual(k.pickSlug(members, { sub: "c", igHandle: "", nickname: "Cindy" }), "cindy");
  assert.strictEqual(k.pickSlug(members, { sub: "c", igHandle: "", nickname: "小花" }, () => "abc123"), "kabc123");
});

test("名片只放公開欄位，不漏年齡、電話、email", () => {
  const card = k.cardView(members.a, signups, events, "2026-12-01");
  assert.strictEqual(card.slug, "ming");
  assert.strictEqual(card.igHandle, "ming");
  assert.strictEqual(card.meetups, 1, "同一場重複報名算一次，還沒辦的場不算");
  const text = JSON.stringify(card);
  assert.ok(!text.includes("line-a") && !text.includes("a@x.tw") && !("age" in card));
});

test("關掉公開或還沒網址的人沒有名片", () => {
  assert.strictEqual(k.cardView(members.b, signups, events), null);
  assert.strictEqual(k.cardView(members.c, signups, events), null);
});

test("這場誰要來：有名片的給網址，其他只給名字，候補不算，同人只算一次", () => {
  const people = k.comingTo("e1", signups, members);
  assert.deepStrictEqual(people.map((p) => [p.name, p.slug]), [["小明", "ming"], ["阿華", ""], ["路人", ""]]);
});

test("數字條：揪咖數、名片數、近 30 天場次（隱藏的不算）", () => {
  assert.deepStrictEqual(k.kakaStats(members, events, "2026-12-01"), { kakas: 3, cards: 1, events30: 1 });
});

test("連結：補 https、擋非網址、去重、認平台", () => {
  const links = k.cleanLinks([
    { url: "instagram.com/we_i_meet" },
    { url: "https://instagram.com/we_i_meet" },
    { url: "javascript:alert(1)" },
    { url: "http://my.site.tw/work", label: "作品集" },
    { url: "not a url" },
  ]);
  assert.deepStrictEqual(links.map((l) => l.url), ["https://instagram.com/we_i_meet", "https://my.site.tw/work"]);
  assert.strictEqual(links[1].label, "作品集");
  assert.strictEqual(k.platformOf("https://www.youtube.com/@x").kind, "youtube");
  assert.strictEqual(k.platformOf("https://classroo.tw/abc").kind, "classroo");
  assert.deepStrictEqual(k.platformOf("https://my.site.tw/work"), { kind: "web", name: "my.site.tw" });
});

test("作品：圖只能是揪可樂上傳的、標題必填", () => {
  const ok = "/kaka-img/kw_0123456789abcdef0123.jpg";
  const works = k.cleanWorks([
    { image: ok, title: "品牌網站", url: "site.tw" },
    { image: "https://evil.tw/x.jpg", title: "外站圖" },
    { image: ok, title: "" },
  ]);
  assert.deepStrictEqual(works, [{ image: ok, title: "品牌網站", url: "https://site.tw/" }]);
});

test("名片帶出連結（含平台）、作品、我提供／我在找", () => {
  const m = { ...members.a, offer: "網站製作", seek: "找設計師", links: [{ url: "https://threads.net/@ming" }], works: [] };
  const card = k.cardView(m, [], []);
  assert.strictEqual(card.offer, "網站製作");
  assert.strictEqual(card.seek, "找設計師");
  assert.strictEqual(card.links[0].kind, "threads");
});
