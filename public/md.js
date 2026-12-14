// 文章 markdown-lite：瀏覽器（post.js、admin 預覽）與伺服器（server.js 先畫好文章給搜尋引擎）共用同一份
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* 行內語法：先 escape 再換 — 連結 [文](http://…)、筆記連結 [文](#筆記)、粗體 **x** */
const inline = (s) =>
  s
    .replace(/\[([^\]]+)\]\(#筆記\)/g, '<a href="#gift" class="po-gift-link" data-gift-open>$1</a>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((\/(?!\/)[^)\s]*)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

/* [[目錄]]：把 ## 和底下的 ### 列成清單，標題加上 id 才跳得過去（## → s1，### → s1-1） */
const TOC_MARK = "[[目錄]]";
// 目錄自己會編號，標題開頭寫的「1. 」就拿掉，免得變成「4.1. 1.」
const plain = (t) => t.replace(/\*\*/g, "").replace(/^\d+\.\s+/, "");
const tocTree = (lines) =>
  lines.reduce((tree, l) => {
    if (l.startsWith("## ")) return [...tree, { text: l.slice(3), subs: [] }];
    if (l.startsWith("### ") && tree.length) {
      const last = tree[tree.length - 1];
      return [...tree.slice(0, -1), { ...last, subs: [...last.subs, l.slice(4)] }];
    }
    return tree;
  }, []);
const tocHtml = (tree) =>
  '<nav class="po-toc"><p class="po-toc-h">內容目錄</p><ol>' +
  tree
    .map((h, i) => {
      const subs = h.subs.length
        ? "<ol>" + h.subs.map((s, j) => `<li><a href="#s${i + 1}-${j + 1}">${plain(s)}</a></li>`).join("") + "</ol>"
        : "";
      return `<li><a href="#s${i + 1}">${plain(h.text)}</a>${subs}</li>`;
    })
    .join("") +
  "</ol></nav>";

/* 單獨一行的 YouTube 連結 → 內嵌播放器。回 { id, start, short }，不是就回 null。
   進來的是已經 escape 過的那一行；只認 youtube.com / youtu.be，影片代號固定 11 個字。 */
const YT_RE = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])([?&#].*)?$/;
const ytOf = (line) => {
  if (/\s|&(?:lt|gt|quot);/.test(line)) return null;
  const m = line.replace(/&amp;/g, "&").match(YT_RE);
  if (!m) return null;
  const t = (m[3] || "").match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?(?:&|$)/);
  const start = t ? Number(t[1] || 0) * 3600 + Number(t[2] || 0) * 60 + Number(t[3] || 0) : 0;
  return { id: m[2], start, short: m[1] === "shorts/" };
};
const ytHtml = (yt) =>
  `<div class="po-yt${yt.short ? " po-yt--short" : ""}"><iframe src="https://www.youtube-nocookie.com/embed/${yt.id}${yt.start ? "?start=" + yt.start : ""}" title="YouTube 影片" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;

/* 區塊語法：## 標題、### 小標、> 引用、- 列表、![](圖)、單獨一行的 YouTube 連結、--- 分隔線、空行分段 */
const renderMd = (src) => {
  const out = [];
  let list = null;
  let quote = null;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push("<p>" + para.map(inline).join("<br>") + "</p>");
    para = [];
  };
  const flushList = () => {
    if (list) out.push("<ul>" + list.map((li) => "<li>" + inline(li) + "</li>").join("") + "</ul>");
    list = null;
  };
  const flushQuote = () => {
    if (quote) out.push("<blockquote>" + quote.map(inline).join("<br>") + "</blockquote>");
    quote = null;
  };
  // 表格：| a | b | 一列一行；第二列 |---|---:| 是分隔（:結尾＝靠右，給數字用）
  let table = null;
  let reveal = false; // 前一行寫了 [[揭密]]：下一個表格最後一欄糊掉，點了才看得到
  const cells = (row) => row.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const flushTable = () => {
    if (!table) return;
    const [head, sep, ...rows] = table;
    const right = sep && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(sep) ? cells(sep).map((c) => c.endsWith(":")) : [];
    const body = sep && right.length ? rows : [sep, ...rows].filter(Boolean);
    const cell = (tag, c, i) => `<${tag}${right[i] ? ' class="num"' : ""}>${inline(c)}</${tag}>`;
    if (reveal) out.push('<p class="po-reveal-hint">點一下格子揭密</p>');
    out.push(
      `<div class="po-table${reveal ? " po-table--reveal" : ""}"><table><thead><tr>` + cells(head).map((c, i) => cell("th", c, i)).join("") + "</tr></thead><tbody>" +
        body.map((r) => "<tr>" + cells(r).map((c, i) => cell("td", c, i)).join("") + "</tr>").join("") +
        "</tbody></table></div>"
    );
    table = null;
    reveal = false;
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
    flushTable();
  };
  const GAP = '<div class="po-gap"></div>';
  let blanks = 0;
  const lines = esc(src).split(/\r?\n/);
  const hasToc = lines.some((l) => l.trim() === TOC_MARK);
  const tree = hasToc ? tocTree(lines.map((l) => l.trim())) : [];
  let h2Count = 0;
  let h3Count = 0;
  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line) {
      flushAll();
      blanks += 1;
      return;
    }
    // 連續兩個以上空行：多留一段空白（呼吸感），內容中間才放
    if (blanks >= 2 && out.length && out[out.length - 1] !== GAP) out.push(GAP);
    blanks = 0;
    if (line.startsWith("|")) {
      flushPara();
      flushList();
      flushQuote();
      (table = table || []).push(line);
      return;
    }
    flushTable();
    // [[筆記]]：文章裡的筆記卡（post-gift.js 填內容；沒筆記的文章就不顯示）
    if (line === "[[揭密]]") {
      flushAll();
      reveal = true;
      return;
    }
    // [[作品]]：作品清單（logo＋名字＋一句話，post-apps.js 接手）
    if (line === "[[作品]]") {
      flushAll();
      out.push('<div class="po-apps" data-apps hidden></div>');
      return;
    }
    // [[Quickky]]：放 Quickky 卡（會員解鎖，post-quickky.js 接手）
    if (line === "[[Quickky]]") {
      flushAll();
      out.push('<div class="po-qk" data-quickky hidden></div>');
      return;
    }
    // [[最新文章]]：最近的文章清單（伺服器 src/post-page.js 填進去）
    if (line === "[[最新文章]]") {
      flushAll();
      out.push('<div class="po-latest" data-latest></div>');
      return;
    }
    if (line === TOC_MARK) {
      flushAll();
      out.push(tocHtml(tree));
      return;
    }
    if (line === "[[筆記]]") {
      flushAll();
      out.push('<div class="po-gift" data-gift-card hidden></div>');
      return;
    }
    // ![說明](網址) ，要小一點就在網址後面加寬度：![說明](網址 =320)。網址可以是 http(s) 或站內路徑（後台貼上的圖是 /blog-img/…）
    const img = line.match(/^!\[([^\]]*)\]\(((?:https?:|\/(?!\/))[^)\s]+)(?: =(\d{2,4}))?\)$/);
    if (img) {
      flushAll();
      const width = img[3] ? ` style="max-width:min(100%, ${Number(img[3])}px)"` : "";
      out.push(`<figure class="po-img"><img src="${img[2]}" alt="${img[1]}" loading="lazy"${width}>${img[1] ? `<figcaption>${img[1]}</figcaption>` : ""}</figure>`);
      return;
    }
    // 單獨一行貼 YouTube 連結：直接變成播放器
    const yt = ytOf(line);
    if (yt) {
      flushAll();
      out.push(ytHtml(yt));
      return;
    }
    if (/^---+$/.test(line)) {
      flushAll();
      out.push("<hr>");
      return;
    }
    if (line.startsWith("### ")) {
      flushAll();
      h3Count += 1;
      const h3Id = hasToc && h2Count ? ` id="s${h2Count}-${h3Count}"` : "";
      out.push(`<h3${h3Id}>` + inline(line.slice(4)) + "</h3>");
      return;
    }
    // 大字句（比 ## 小）：!! 能用，但超級麻煩。　藍色：!!藍 老闆真的很會。
    const em = line.match(/^!!(藍)?\s+(.+)$/);
    if (em) {
      flushAll();
      out.push(`<p class="po-em${em[1] ? " po-em--blue" : ""}">` + inline(em[2]) + "</p>");
      return;
    }
    // 大字金句：# 這，就是聚會真正的意義。
    if (line.startsWith("# ")) {
      flushAll();
      out.push('<p class="po-big">' + inline(line.slice(2)) + "</p>");
      return;
    }
    if (line.startsWith("## ")) {
      flushAll();
      h2Count += 1;
      h3Count = 0;
      out.push((hasToc ? `<h2 id="s${h2Count}">` : "<h2>") + inline(line.slice(3)) + "</h2>");
      return;
    }
    if (line.startsWith("&gt; ") || line === "&gt;") {
      flushPara();
      flushList();
      (quote = quote || []).push(line.replace(/^&gt;\s?/, ""));
      return;
    }
    if (line.startsWith("- ")) {
      flushPara();
      flushQuote();
      (list = list || []).push(line.slice(2));
      return;
    }
    flushList();
    flushQuote();
    para.push(line);
  });
  flushAll();
  return out.join("");
};

if (typeof module !== "undefined") module.exports = { renderMd, esc };
