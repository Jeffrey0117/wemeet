const test = require("node:test");
const assert = require("node:assert");
const { parseQuickkyUrl, createAbout } = require("../src/about");

const BASE = "https://qk.example";
const PROFILE = { slug: "jeff", displayName: "姚均達", avatarUrl: "https://img/a.jpg", bio: "做自己最酷" };
const CARDS = [
  { id: "c1", title: "如果你想了解我", emoji: "🙋", subtitle: null, image: "https://img/1.jpg", excerpt: "低調貓", url: BASE + "/jeff/c1" },
  { id: "c2", title: "座右銘", emoji: "💬", subtitle: null, image: null, excerpt: "希望你聽過", url: BASE + "/jeff/c2" },
];
const FULL = { id: "c1", title: "如果你想了解我", blocks: [{ type: "image", url: "https://img/1.jpg" }, { type: "text", content: "## 低調貓" }], user_id: "secret" };

const fakeFetch = (calls, fail) => async (url) => {
  calls.push(url);
  if (fail) throw new Error("down");
  const body =
    url === BASE + "/api/public/profiles/jeff" ? { success: true, data: PROFILE }
      : url === BASE + "/api/public/profiles/jeff/cards" ? { success: true, data: CARDS }
        : url === BASE + "/api/cards/c1" ? { success: true, data: FULL }
          : null;
  return { ok: Boolean(body), json: async () => body };
};

test("Quickky 網址拆出網域和帳號", () => {
  assert.deepStrictEqual(parseQuickkyUrl(BASE + "/jeff"), { origin: BASE, slug: "jeff" });
  assert.deepStrictEqual(parseQuickkyUrl(BASE + "/jeff/"), { origin: BASE, slug: "jeff" });
  assert.strictEqual(parseQuickkyUrl(""), null);
  assert.strictEqual(parseQuickkyUrl("not a url"), null);
});

test("關於我：名片＋第一張卡全文當自介＋其他卡摘要；不帶出 user_id", async () => {
  const calls = [];
  const about = createAbout({ quickkyUrl: BASE + "/jeff", fetchImpl: fakeFetch(calls) });
  const data = await about.load();
  assert.strictEqual(data.profile.displayName, "姚均達");
  assert.strictEqual(data.intro.title, "如果你想了解我");
  assert.strictEqual(data.intro.blocks.length, 2);
  assert.deepStrictEqual(data.cards.map((c) => c.id), ["c2"]);
  assert.strictEqual(data.quickkyUrl, BASE + "/jeff");
  assert.strictEqual(JSON.stringify(data).includes("secret"), false);
});

test("十分鐘內再讀用快取，不再打 Quickky", async () => {
  const calls = [];
  let t = 0;
  const about = createAbout({ quickkyUrl: BASE + "/jeff", fetchImpl: fakeFetch(calls), now: () => t });
  await about.load();
  const n = calls.length;
  t = 5 * 60 * 1000;
  await about.load();
  assert.strictEqual(calls.length, n);
  t = 11 * 60 * 1000;
  await about.load();
  assert.ok(calls.length > n);
});

test("Quickky 掛了：有舊資料就用舊的，沒有就回 null", async () => {
  const calls = [];
  let fail = false;
  let t = 0;
  const flaky = async (url) => fakeFetch(calls, fail)(url);
  const about = createAbout({ quickkyUrl: BASE + "/jeff", fetchImpl: flaky, now: () => t });
  const first = await about.load();
  fail = true;
  t = 20 * 60 * 1000;
  assert.deepStrictEqual(await about.load(), first);
  const fresh = createAbout({ quickkyUrl: BASE + "/jeff", fetchImpl: fakeFetch([], true) });
  assert.strictEqual(await fresh.load(), null);
  assert.strictEqual(await createAbout({ quickkyUrl: "" }).load(), null);
});
