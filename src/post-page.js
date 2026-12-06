// 文章頁先在伺服器畫好：標題、封面、內文直接寫進 HTML，搜尋引擎讀得到、讀者也不用等 JS。
// 另外產 sitemap.xml，讓 Google 找得到每一篇。
const { renderMd, esc } = require("../public/md.js");

const SITE = "https://wemeet.pipee.tw";

const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const absUrl = (p) => (!p ? "" : p.startsWith("http") ? p : SITE + p);

const articleLd = (post, pageUrl, desc) =>
  JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: desc,
    image: absUrl(post.cover) || SITE + "/og.png",
    datePublished: post.createdAt,
    dateModified: post.updatedAt || post.createdAt,
    author: { "@type": "Person", name: "Jeffrey" },
    publisher: { "@type": "Organization", name: "Chill Club 揪可樂", logo: { "@type": "ImageObject", url: SITE + "/logo.png" } },
    mainEntityOfPage: pageUrl,
    inLanguage: "zh-Hant-TW",
  }).replace(/</g, "\\u003c");

// [[最新文章]] 的清單：標題連結＋日期・分類；沒文章就整塊拿掉
const LATEST_SLOT = '<div class="po-latest" data-latest></div>';
const latestHtml = (latest) =>
  latest.length
    ? '<ul class="po-latest-list">' +
      latest
        .map((p) => {
          const meta = [fmtDate(p.createdAt), p.category].filter(Boolean).join("・");
          return `<li><a href="/blog/${esc(encodeURIComponent(p.slug))}">${esc(p.title)}</a><span>${esc(meta)}</span></li>`;
        })
        .join("") +
      "</ul>"
    : "";

const fillPostHtml = (html, post, { pageUrl, desc, latest = [] }) => {
  const cat = post.category || "揪可樂誌";
  const cover = post.cover
    ? `<figure class="po-cover" id="po-cover-wrap">\n      <img id="po-cover" src="${esc(post.cover)}" alt="${esc(post.title)}" fetchpriority="high" decoding="async">\n    </figure>`
    : null;
  let out = html
    .replace(/<link rel="canonical" href="[^"]*">/, () => `<link rel="canonical" href="${esc(pageUrl)}">`)
    .replace('<script type="application/ld+json">null</script>', () => `<script type="application/ld+json">${articleLd(post, pageUrl, desc)}</script>`)
    .replace('<a class="bj-badge" id="po-kicker"></a>', () => `<a class="bj-badge" id="po-kicker" href="/blog?c=${esc(encodeURIComponent(cat))}">${esc(cat)}</a>`)
    .replace('<span id="po-date"></span>', () => `<span id="po-date">${esc(fmtDate(post.createdAt))}</span>`)
    .replace('<h1 class="po-title" id="po-title"></h1>', () => `<h1 class="po-title" id="po-title">${esc(post.title)}</h1>`)
    .replace('<div class="po-body" id="po-body"></div>', () => `<div class="po-body" id="po-body">${renderMd(post.md || "").split(LATEST_SLOT).join(latestHtml(latest))}</div>`);
  if (cover) out = out.replace(/<figure class="po-cover" id="po-cover-wrap" hidden>[\s\S]*?<\/figure>/, () => cover);
  return out;
};

const sitemapXml = (posts) => {
  const urls = [
    { loc: SITE + "/" },
    { loc: SITE + "/blog" },
    ...posts.map((p) => ({ loc: SITE + "/blog/" + encodeURIComponent(p.slug), lastmod: p.updatedAt || p.createdAt })),
  ];
  const body = urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(String(u.lastmod).slice(0, 10))}</lastmod>` : ""}</url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
};

module.exports = { fillPostHtml, sitemapXml };
