const test = require("node:test");
const assert = require("node:assert");
const core = require("../public/post-editor-core.js");

test("insertBlock puts the text on its own line at the cursor", () => {
  const mid = core.insertBlock("第一段第二段", 3, 3, "![](x)");
  assert.strictEqual(mid.text, "第一段\n![](x)\n第二段");
  assert.strictEqual(mid.cursor, "第一段\n![](x)\n".length);

  const empty = core.insertBlock("", 0, 0, "![](x)");
  assert.strictEqual(empty.text, "![](x)\n");
  assert.strictEqual(empty.cursor, empty.text.length);

  const afterNewline = core.insertBlock("第一段\n", 4, 4, "![](x)");
  assert.strictEqual(afterNewline.text, "第一段\n![](x)\n");
});

test("insertBlock replaces the selected text", () => {
  const r = core.insertBlock("甲乙丙", 1, 2, "![](x)");
  assert.strictEqual(r.text, "甲\n![](x)\n丙");
});

test("placeholder is swapped for the image, or removed on failure", () => {
  const mark = core.placeholder("ab12");
  const text = "前\n" + mark + "\n後";
  assert.strictEqual(core.resolvePlaceholder(text, "ab12", "/blog-img/a.webp"), "前\n![](/blog-img/a.webp)\n後");
  assert.strictEqual(core.resolvePlaceholder(text, "ab12", ""), "前\n後");
  // 使用者把佔位字刪掉了：圖接在最後，不要弄丟
  assert.strictEqual(core.resolvePlaceholder("前", "ab12", "/blog-img/a.webp"), "前\n![](/blog-img/a.webp)\n");
  assert.strictEqual(core.resolvePlaceholder("前", "ab12", ""), "前");
});

test("leftover placeholders are cleaned out of a restored draft", () => {
  const text = "前\n" + core.placeholder("ab12") + "\n![](/blog-img/a.webp)\n" + core.placeholder("zz90");
  assert.strictEqual(core.stripPlaceholders(text), "前\n![](/blog-img/a.webp)\n");
  assert.strictEqual(core.stripPlaceholders(undefined), "");
});

test("two uploads in flight do not touch each other's placeholder", () => {
  const text = core.placeholder("aaaa") + "\n" + core.placeholder("bbbb") + "\n";
  const one = core.resolvePlaceholder(text, "bbbb", "/blog-img/b.webp");
  assert.strictEqual(one, core.placeholder("aaaa") + "\n![](/blog-img/b.webp)\n");
});

test("a placeholder is not a valid image, so a half-uploaded post never shows a broken picture", () => {
  const { renderMd } = require("../public/md.js");
  assert.doesNotMatch(renderMd(core.placeholder("ab12")), /<img/);
});

test("firstImage finds the first picture in the body", () => {
  assert.strictEqual(core.firstImage("字\n![說明](https://a.tw/x.jpg =320)\n![](/blog-img/b.webp)"), "https://a.tw/x.jpg");
  assert.strictEqual(core.firstImage("![](/blog-img/b.webp)"), "/blog-img/b.webp");
  assert.strictEqual(core.firstImage("沒有圖 [連結](https://a.tw)"), "");
  assert.strictEqual(core.firstImage(core.placeholder("ab12")), "");
});

test("fitWidth only shrinks, and keeps the shape", () => {
  assert.deepStrictEqual(core.fitWidth(3200, 2400, 1600), { width: 1600, height: 1200 });
  assert.deepStrictEqual(core.fitWidth(800, 600, 1600), { width: 800, height: 600 });
  assert.deepStrictEqual(core.fitWidth(1601, 3, 1600), { width: 1600, height: 3 });
});

test("draft keys are per post, with one for a new post", () => {
  assert.strictEqual(core.draftKey(""), "wemeet_post_draft:new");
  assert.strictEqual(core.draftKey("post_abc"), "wemeet_post_draft:post_abc");
});

test("draftDiffers ignores a draft that matches what is saved", () => {
  const post = { title: "題", slug: "t", category: "", cover: "", excerpt: "", md: "內文", giftTitle: "", giftMd: "" };
  assert.strictEqual(core.draftDiffers({ ...post }, post), false);
  assert.strictEqual(core.draftDiffers({ ...post, md: "內文改過" }, post), true);
  // 伺服器上沒有的欄位（舊文章沒有 giftMd）跟空字串算一樣
  assert.strictEqual(core.draftDiffers(post, { title: "題", slug: "t", md: "內文" }), false);
  assert.strictEqual(core.draftDiffers(null, post), false);
});

test("isBlank tells an untouched editor from one with something in it", () => {
  assert.strictEqual(core.isBlank({ title: " ", md: "\n" }), true);
  assert.strictEqual(core.isBlank({ title: "", md: "", cover: "/blog-img/a.webp" }), false);
  assert.strictEqual(core.isBlank(null), true);
});
