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

/* ---------- 選取文字後套格式（引用、粗體、標題、列表、連結） ---------- */
const { renderMd: render } = require("../public/md.js");
const applied = (r) => r.text;

test("formatLines turns the selected lines into a quote, and back", () => {
  const src = "甲\n乙\n丙";
  const on = core.formatLines(src, 0, 3, "> ");
  assert.strictEqual(on.text, "> 甲\n> 乙\n丙");
  assert.deepStrictEqual([on.start, on.end], [0, "> 甲\n> 乙".length]);
  const off = core.formatLines(on.text, on.start, on.end, "> ");
  assert.strictEqual(off.text, src);
  assert.deepStrictEqual([off.start, off.end], [0, 3]);
});

test("formatLines works on whole lines even when the selection starts and ends mid-line", () => {
  assert.strictEqual(applied(core.formatLines("第一行\n第二行很長\n第三行", 5, 7, "> ")), "第一行\n> 第二行很長\n第三行");
  // 游標只是停在某一行（沒選字）也算那一行
  assert.strictEqual(applied(core.formatLines("第一行\n第二行", 5, 5, "> ")), "第一行\n> 第二行");
});

test("formatLines leaves the next line alone when the selection ends right after a line break", () => {
  assert.strictEqual(applied(core.formatLines("甲\n乙\n丙", 0, 4, "> ")), "> 甲\n> 乙\n丙");
});

test("a quote with blank lines inside stays one quote on the page", () => {
  const r = core.formatLines("前\n\n甲\n\n乙\n\n後", 3, 7, "> ");
  assert.strictEqual(r.text, "前\n\n> 甲\n>\n> 乙\n\n後");
  assert.strictEqual((render(r.text).match(/<blockquote>/g) || []).length, 1);
  assert.strictEqual(applied(core.formatLines(r.text, r.start, r.end, "> ")), "前\n\n甲\n\n乙\n\n後");
});

test("blank lines at the edges of the selection are not pulled into the quote", () => {
  assert.strictEqual(applied(core.formatLines("\n甲\n乙\n\n後", 0, 6, "> ")), "\n> 甲\n> 乙\n\n後");
});

test("formatLines swaps one kind of line for another instead of stacking them", () => {
  assert.strictEqual(applied(core.formatLines("> 甲\n> 乙", 0, 7, "- ")), "- 甲\n- 乙");
  assert.strictEqual(applied(core.formatLines("### 小標", 0, 3, "## ")), "## 小標");
  assert.strictEqual(applied(core.formatLines("## 標題", 0, 3, "## ")), "標題");
  // 列表不碰空行
  assert.strictEqual(applied(core.formatLines("甲\n\n乙", 0, 4, "- ")), "- 甲\n\n- 乙");
  // 只選到一部分是引用：全部變成引用，不是把那一部分取消
  assert.strictEqual(applied(core.formatLines("> 甲\n乙", 0, 5, "> ")), "> 甲\n> 乙");
});

test("formatInline makes the selection bold, and back", () => {
  const on = core.formatInline("我覺得很重要啊", 3, 6, "**");
  assert.strictEqual(on.text, "我覺得**很重要**啊");
  assert.strictEqual(on.text.slice(on.start, on.end), "**很重要**");
  assert.strictEqual(applied(core.formatInline(on.text, on.start, on.end, "**")), "我覺得很重要啊");
  // 只選到裡面的字（沒選到星號）也能取消
  assert.strictEqual(applied(core.formatInline(on.text, 5, 8, "**")), "我覺得很重要啊");
});

test("formatInline keeps spaces outside the stars and handles several lines", () => {
  assert.strictEqual(applied(core.formatInline("a 重點 b", 1, 5, "**")), "a **重點** b");
  assert.strictEqual(applied(core.formatInline("甲\n\n乙", 0, 4, "**")), "**甲**\n\n**乙**");
  assert.match(render(core.formatInline("甲\n乙", 0, 3, "**").text), /<strong>甲<\/strong><br><strong>乙<\/strong>/);
});

test("formatInline with nothing selected leaves the cursor between the stars", () => {
  const r = core.formatInline("甲乙", 1, 1, "**");
  assert.strictEqual(r.text, "甲****乙");
  assert.deepStrictEqual([r.start, r.end], [3, 3]);
});

test("formatLink wraps the selection and puts the cursor where the missing part goes", () => {
  const words = core.formatLink("看這篇文章吧", 1, 5);
  assert.strictEqual(words.text, "看[這篇文章]()吧");
  assert.deepStrictEqual([words.start, words.end], ["看[這篇文章](".length, "看[這篇文章](".length]);
  const url = core.formatLink("https://a.tw/x", 0, 14);
  assert.strictEqual(url.text, "[](https://a.tw/x)");
  assert.deepStrictEqual([url.start, url.end], [1, 1]);
});

test("changedSpan finds the smallest piece that differs, so undo only undoes that", () => {
  assert.deepStrictEqual(core.changedSpan("甲\n乙\n丙", "甲\n> 乙\n丙"), { from: 2, to: 2, insert: "> " });
  assert.deepStrictEqual(core.changedSpan("甲**乙**丙", "甲乙丙"), { from: 1, to: 6, insert: "乙" });
  assert.deepStrictEqual(core.changedSpan("一樣", "一樣"), { from: 2, to: 2, insert: "" });
  assert.deepStrictEqual(core.changedSpan("aaa", "aa"), { from: 2, to: 3, insert: "" });
});

test("bold over several lines comes back off cleanly", () => {
  const twice = (src, s, e) => { const on = core.formatInline(src, s, e, "**"); return core.formatInline(on.text, on.start, on.end, "**").text; };
  assert.strictEqual(twice("甲\n乙", 0, 3), "甲\n乙");
  assert.strictEqual(twice(" 甲 ", 0, 3), " 甲 ");
  // 有一行已經是粗體：補齊其他行，不是把那一行拿掉
  assert.strictEqual(core.formatInline("**甲**\n乙", 0, 7, "**").text, "**甲**\n**乙**");
});

test("bold goes inside a heading, list or quote marker, not around it", () => {
  const r = core.formatInline("## 甲\n- 乙\n> 丙", 0, 13, "**");
  assert.strictEqual(r.text, "## **甲**\n- **乙**\n> **丙**");
  assert.match(render(r.text), /<h2><strong>甲<\/strong><\/h2><ul><li><strong>乙<\/strong><\/li><\/ul><blockquote><strong>丙<\/strong><\/blockquote>/);
  // 從行中間開始選的，開頭長得像記號也只是字
  assert.strictEqual(core.formatInline("a - b", 2, 5, "**").text, "a **- b**");
});

test("formatLines at the very start of a post that opens with a blank line adds nothing", () => {
  assert.strictEqual(core.formatLines("\n甲", 0, 1, "> ").text, "\n甲");
  assert.strictEqual(core.formatLines("\n甲", 0, 0, "> ").text, "\n甲");
});
