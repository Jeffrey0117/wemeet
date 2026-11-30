const test = require("node:test");
const assert = require("node:assert");
const { salonView } = require("../src/salon");

const RAW = {
  _說明: "x",
  mentors: [
    { id: "m1", name: "技術職人流", role: "技術職人", avatar: "/salon/a.jpg", intro: "介紹", youtube: "https://www.youtube.com/@x", classroo: "javascript:alert(1)" },
  ],
  courses: [
    { id: "html", mentor: "m1", title: "HTML", tag: "免費課程", playlist: "PLabc_123-x", cover: "K6RVZxDZD7Q", desc: "說明", classroo: "https://classroo.tw/x" },
    { id: "ghost", mentor: "nobody", title: "沒有職人", playlist: "PLzzz", cover: "aaaaaaaaaaa" },
    { id: "bad", mentor: "m1", title: "播放清單亂填", playlist: "<script>", cover: "aaaaaaaaaaa" },
  ],
};

test("課程接上職人；找不到職人、播放清單格式不對的課不出現", () => {
  const v = salonView(RAW);
  assert.deepStrictEqual(v.courses.map((c) => c.id), ["html"]);
  assert.strictEqual(v.courses[0].mentor.name, "技術職人流");
  assert.strictEqual(v.courses[0].classroo, "https://classroo.tw/x");
});

test("連結只收 https，其他清空（不會出現奇怪的按鈕）", () => {
  const v = salonView(RAW);
  assert.strictEqual(v.mentors[0].classroo, "");
  assert.strictEqual(v.mentors[0].youtube, "https://www.youtube.com/@x");
});

test("沒資料也不會壞", () => {
  assert.deepStrictEqual(salonView(null), { mentors: [], courses: [] });
});
