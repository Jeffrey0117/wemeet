const test = require("node:test");
const assert = require("node:assert");
const { renderMd } = require("../public/md.js");

test("images uploaded to this site use a site path", () => {
  const html = renderMd("![說明](/blog-img/bi_0123456789abcdef0123.webp =320)");
  assert.match(html, /<img src="\/blog-img\/bi_0123456789abcdef0123\.webp" alt="說明"/);
  assert.match(html, /max-width:min\(100%, 320px\)/);
  // 兩個斜線開頭是別的網站，不當成站內圖
  assert.doesNotMatch(renderMd("![](//evil.tw/x.png)"), /<img/);
});

test("一個空行分段；同段的換行變 <br>", () => {
  assert.strictEqual(renderMd("一\n二\n\n三"), "<p>一<br>二</p><p>三</p>");
});

test("連續兩個以上空行＝多留一段呼吸的空白，只放一個", () => {
  assert.strictEqual(renderMd("一\n\n\n強\n\n\n\n二"), '<p>一</p><div class="po-gap"></div><p>強</p><div class="po-gap"></div><p>二</p>');
});

test("[[筆記]] 一行＝文章裡的筆記卡（內容由 post-gift.js 填）", () => {
  assert.strictEqual(renderMd("想學嗎？\n\n[[筆記]]"), '<p>想學嗎？</p><div class="po-gift" data-gift-card hidden></div>');
});

test("[文字](#筆記)＝打開筆記彈窗的連結", () => {
  assert.strictEqual(
    renderMd("送給大家，[下載連結在這](#筆記)"),
    '<p>送給大家，<a href="#gift" class="po-gift-link" data-gift-open>下載連結在這</a></p>'
  );
});

test("| 表格 |：第一列是表頭、第二列 --- 分隔，格子裡可以用粗體", () => {
  assert.strictEqual(
    renderMd("| 指標 | 數字 |\n|---|---:|\n| **停留** | 311 秒 |\n| 頁數 | 2.26 |"),
    '<div class="po-table"><table><thead><tr><th>指標</th><th class="num">數字</th></tr></thead>' +
      '<tbody><tr><td><strong>停留</strong></td><td class="num">311 秒</td></tr><tr><td>頁數</td><td class="num">2.26</td></tr></tbody></table></div>'
  );
});

test("[[Quickky]] 一行＝放 Quickky 卡的位置（內容由 post-quickky.js 填）", () => {
  assert.strictEqual(renderMd("看完整的我\n\n[[Quickky]]"), '<p>看完整的我</p><div class="po-qk" data-quickky hidden></div>');
});

test("[[作品]] 一行＝作品清單的位置（內容由 post-apps.js 填）", () => {
  assert.strictEqual(renderMd("[[作品]]"), '<div class="po-apps" data-apps hidden></div>');
});

test("[[揭密]] 放在表格前一行：表格最後一欄糊掉，點了才看得到", () => {
  assert.strictEqual(
    renderMd("[[揭密]]\n| 數字 | 是什麼 |\n|---|---|\n| 11.5 萬 | IG 粉絲 |"),
    '<p class="po-reveal-hint">點一下格子揭密</p><div class="po-table po-table--reveal"><table><thead><tr><th>數字</th><th>是什麼</th></tr></thead>' +
      "<tbody><tr><td>11.5 萬</td><td>IG 粉絲</td></tr></tbody></table></div>"
  );
  assert.ok(!renderMd("| a |\n|---|\n| b |").includes("reveal"));
});

test("開頭、結尾的空行不留空白", () => {
  assert.strictEqual(renderMd("\n\n\n一\n\n\n"), "<p>一</p>");
});

test("圖片網址後面加 =寬度 就縮小，手機上不超出畫面", () => {
  const html = renderMd("![說明](https://a.tw/x.jpg =320)");
  assert.match(html, /<img src="https:\/\/a\.tw\/x\.jpg" alt="說明" loading="lazy" style="max-width:min\(100%, 320px\)">/);
  assert.doesNotMatch(renderMd("![說明](https://a.tw/x.jpg)"), /style=/);
});

test("[[目錄]] 一行＝列出所有 ## 標題，點了跳到那段", () => {
  assert.strictEqual(
    renderMd("開頭\n\n[[目錄]]\n\n## 第一種\n\n內文\n\n## 第二種 **好**"),
    '<p>開頭</p><nav class="po-toc"><p class="po-toc-h">內容目錄</p><ol>' +
      '<li><a href="#s1">第一種</a></li><li><a href="#s2">第二種 好</a></li></ol></nav>' +
      '<h2 id="s1">第一種</h2><p>內文</p><h2 id="s2">第二種 <strong>好</strong></h2>'
  );
});

test("[[目錄]] 也列 ### 小標，掛在上一個 ## 底下", () => {
  assert.strictEqual(
    renderMd("[[目錄]]\n\n## 大\n\n### 小一\n\n### 小二\n\n## 大二"),
    '<nav class="po-toc"><p class="po-toc-h">內容目錄</p><ol>' +
      '<li><a href="#s1">大</a><ol><li><a href="#s1-1">小一</a></li><li><a href="#s1-2">小二</a></li></ol></li>' +
      '<li><a href="#s2">大二</a></li></ol></nav>' +
      '<h2 id="s1">大</h2><h3 id="s1-1">小一</h3><h3 id="s1-2">小二</h3><h2 id="s2">大二</h2>'
  );
});

test("目錄自己編號：標題開頭的「1. 」在目錄裡拿掉，內文照留", () => {
  const html = renderMd("[[目錄]]\n\n## 大\n\n### 1. 開 App");
  assert.match(html, /<a href="#s1-1">開 App<\/a>/);
  assert.match(html, /<h3 id="s1-1">1. 開 App<\/h3>/);
});

test("!! 開頭＝大字句（比標題小）；!!藍 ＝藍色大字句", () => {
  assert.strictEqual(renderMd("!! 能用，但**超級**麻煩。"), '<p class="po-em">能用，但<strong>超級</strong>麻煩。</p>');
  assert.strictEqual(renderMd("!!藍 老闆真的很會。"), '<p class="po-em po-em--blue">老闆真的很會。</p>');
});

test("沒寫 [[目錄]] 的文章，標題不加 id", () => {
  assert.strictEqual(renderMd("## 小標"), "<h2>小標</h2>");
});

test("站內連結 [文](/blog/x) 也會變連結，在同一頁開", () => {
  assert.strictEqual(renderMd("看[這篇](/blog/x)"), '<p>看<a href="/blog/x">這篇</a></p>');
  assert.strictEqual(renderMd("[壞](//evil.tw)"), "<p>[壞](//evil.tw)</p>");
});

test("# 開頭是大字金句（## 還是小標）", () => {
  assert.strictEqual(renderMd("# 這，就是聚會真正的意義。"), '<p class="po-big">這，就是聚會真正的意義。</p>');
  assert.strictEqual(renderMd("## 小標"), "<h2>小標</h2>");
});

test("a YouTube link on its own line becomes an embedded player", () => {
  const id = "dQw4w9WgXcQ";
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&list=PLabc&index=2`,
    `https://m.youtube.com/watch?feature=share&v=${id}`,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?si=abcDEF_123`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ]) {
    const html = renderMd("前面\n\n" + url + "\n\n後面");
    assert.match(html, new RegExp(`<div class="po-yt"><iframe src="https://www\\.youtube-nocookie\\.com/embed/${id}"`), url);
    assert.match(html, /allowfullscreen/);
    assert.match(html, /<p>前面<\/p>.*<p>後面<\/p>/s);
  }
});

test("YouTube start time and shorts are kept", () => {
  assert.match(renderMd("https://youtu.be/dQw4w9WgXcQ?t=90"), /embed\/dQw4w9WgXcQ\?start=90"/);
  assert.match(renderMd("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s"), /embed\/dQw4w9WgXcQ\?start=90"/);
  assert.match(renderMd("https://www.youtube.com/shorts/dQw4w9WgXcQ"), /<div class="po-yt po-yt--short"><iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/);
});

test("only a bare YouTube link on its own line embeds", () => {
  // 句子裡的連結、markdown 連結、別的網站、長得像但不是的，都照原樣
  for (const src of [
    "看這個 https://youtu.be/dQw4w9WgXcQ 很好笑",
    "[影片](https://youtu.be/dQw4w9WgXcQ)",
    "https://vimeo.com/123456789",
    "https://evil.tw/youtu.be/dQw4w9WgXcQ",
    "https://youtu.be/short",
    'https://youtu.be/dQw4w9WgXcQ?x="><script>alert(1)</script>',
  ]) {
    assert.doesNotMatch(renderMd(src), /<iframe/, src);
  }
});
