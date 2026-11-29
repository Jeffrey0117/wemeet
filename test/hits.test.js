const test = require("node:test");
const assert = require("node:assert");
const { addHit, countsOf } = require("../src/hits");

test("一次造訪：累積＋1、今天＋1", () => {
  const a = addHit({ total: 0, days: {} }, "2026-11-29");
  assert.deepStrictEqual(a, { total: 1, days: { "2026-11-29": 1 } });
  const b = addHit(a, "2026-11-29");
  assert.deepStrictEqual(countsOf(b, "2026-11-29"), { today: 2, total: 2 });
});

test("換一天：今天從 0 開始，累積照算", () => {
  const a = addHit(addHit({ total: 5, days: { "2026-11-28": 5 } }, "2026-11-29"), "2026-11-29");
  assert.deepStrictEqual(countsOf(a, "2026-11-29"), { today: 2, total: 7 });
  assert.deepStrictEqual(countsOf(a, "2026-11-30"), { today: 0, total: 7 });
});

test("只留最近 60 天的每日數字（累積不受影響）", () => {
  let s = { total: 0, days: {} };
  for (let i = 1; i <= 70; i += 1) s = addHit(s, `2026-01-${String(i).padStart(2, "0")}`.replace(/-(\d{2})$/, (m, d) => "-" + d));
  assert.strictEqual(Object.keys(s.days).length, 60);
  assert.strictEqual(s.total, 70);
});

test("壞掉的資料也不會出事", () => {
  assert.deepStrictEqual(countsOf(null, "2026-11-29"), { today: 0, total: 0 });
  assert.deepStrictEqual(addHit(undefined, "2026-11-29"), { total: 1, days: { "2026-11-29": 1 } });
});
