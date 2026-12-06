const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { fillPostHtml, sitemapXml } = require("../src/post-page");

const template = fs.readFileSync(path.join(__dirname, "..", "public", "post.html"), "utf8");
const post = {
  slug: "taichung-x",
  title: "台中 <小聚>",
  category: "台中小聚",
  cover: "/media/a.jpg",
  md: "## 開場\n那天下雨。\n- 一\n> 引用",
  createdAt: "2026-11-28T03:00:00.000Z",
};
const pageUrl = "https://wemeet.pipee.tw/blog/taichung-x";

test("文章內文、標題、封面直接寫進 HTML", () => {
  const html = fillPostHtml(template, post, { pageUrl, desc: "d" });
  assert.match(html, /<h1 class="po-title" id="po-title">台中 &lt;小聚&gt;<\/h1>/);
  assert.match(html, /<div class="po-body" id="po-body"><h2>開場<\/h2><p>那天下雨。<\/p><ul><li>一<\/li><\/ul><blockquote>引用<\/blockquote><\/div>/);
  assert.match(html, /<img id="po-cover" src="\/media\/a.jpg"[^>]*fetchpriority="high"/);
  assert.doesNotMatch(html, /po-cover-wrap" hidden/);
  assert.match(html, /<a class="bj-badge" id="po-kicker" href="\/blog\?c=%E5%8F%B0[^"]*">台中小聚<\/a>/);
  assert.match(html, /<span id="po-date">2026-11-28<\/span>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/wemeet.pipee.tw\/blog\/taichung-x">/);
});

test("結構化資料可以解析，標題裡的 < 不會斷掉 script", () => {
  const html = fillPostHtml(template, post, { pageUrl, desc: "d" });
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m);
  const ld = JSON.parse(m[1]);
  assert.strictEqual(ld.headline, "台中 <小聚>");
  assert.strictEqual(ld.image, "https://wemeet.pipee.tw/media/a.jpg");
});

test("沒封面就保持隱藏", () => {
  const html = fillPostHtml(template, { ...post, cover: "" }, { pageUrl, desc: "d" });
  assert.match(html, /po-cover-wrap" hidden/);
});

test("sitemap 列首頁、部落格與每篇文章", () => {
  const xml = sitemapXml([post]);
  assert.match(xml, /<loc>https:\/\/wemeet.pipee.tw\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/wemeet.pipee.tw\/blog\/taichung-x<\/loc><lastmod>2026-11-28<\/lastmod>/);
});

test("作者名字和頭像連到關於我", () => {
  const html = fillPostHtml(template, post, { pageUrl, desc: "d" });
  assert.match(html, /<a class="po-author" href="\/about">Jeffrey<\/a>/);
  assert.match(html, /<a class="po-avatar-link" href="\/about"[^>]*><img class="po-avatar"/);
});

test("[[最新文章]]：伺服器直接把最近的文章列進去（網內互連，搜尋引擎看得到）", () => {
  const latest = [
    { slug: "b", title: "第二篇 <新>", category: "技術", createdAt: "2026-12-06T03:00:00.000Z" },
    { slug: "a", title: "第一篇", category: "", createdAt: "2026-11-29T03:00:00.000Z" },
  ];
  const html = fillPostHtml(template, { ...post, md: "## 最近\n\n[[最新文章]]" }, { pageUrl, desc: "d", latest });
  assert.match(
    html,
    /<ul class="po-latest-list"><li><a href="\/blog\/b">第二篇 &lt;新&gt;<\/a><span>2026-12-06・技術<\/span><\/li><li><a href="\/blog\/a">第一篇<\/a><span>2026-11-29<\/span><\/li><\/ul>/
  );
});

test("沒有最新文章可列時，[[最新文章]] 不留空殼", () => {
  const html = fillPostHtml(template, { ...post, md: "[[最新文章]]" }, { pageUrl, desc: "d" });
  assert.doesNotMatch(html, /po-latest/);
});
