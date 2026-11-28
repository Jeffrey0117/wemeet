// 揪可樂誌：文章列表（部落格式：標題 → 分類/作者/日期 → 大圖 → 摘要 → 繼續閱讀）
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const metaRow = (p) => {
  const row = el("div", "bj-meta");
  if (p.category) {
    const badge = el("a", "bj-badge", p.category);
    badge.href = "/blog?c=" + encodeURIComponent(p.category);
    row.appendChild(badge);
  }
  row.appendChild(el("span", null, "Jeffrey"));
  row.appendChild(el("span", null, fmtDate(p.createdAt)));
  return row;
};

const postItem = (p) => {
  const url = "/blog/" + encodeURIComponent(p.slug);
  const item = el("article", "bj-item");
  const h = el("h2", "bj-item-title");
  const titleLink = el("a", null, p.title);
  titleLink.href = url;
  h.appendChild(titleLink);
  item.appendChild(h);
  item.appendChild(metaRow(p));
  if (p.cover) {
    const imgLink = el("a", "bj-item-cover");
    imgLink.href = url;
    const img = el("img");
    img.src = p.cover;
    img.alt = p.title;
    img.loading = "lazy";
    imgLink.appendChild(img);
    item.appendChild(imgLink);
  }
  if (p.excerpt) item.appendChild(el("p", "bj-item-excerpt", p.excerpt));
  const more = el("a", "bj-btn", "繼續閱讀");
  more.href = url;
  item.appendChild(more);
  return item;
};

const load = async () => {
  const list = document.getElementById("bl-list");
  const cat = new URLSearchParams(location.search).get("c") || "";
  try {
    const res = await fetch("/api/posts");
    const { posts = [] } = await res.json();
    const shown = cat ? posts.filter((p) => p.category === cat) : posts;
    list.textContent = "";
    if (cat) {
      const head = el("p", "bj-filter", `分類：${cat}・${shown.length} 篇　`);
      const all = el("a", null, "看全部");
      all.href = "/blog";
      head.appendChild(all);
      list.appendChild(head);
    }
    if (!shown.length) {
      list.appendChild(el("p", "bl-empty", "第一篇正在路上。"));
      return;
    }
    shown.forEach((p) => list.appendChild(postItem(p)));
  } catch (err) {
    list.textContent = "";
    list.appendChild(el("p", "bl-empty", "載入失敗，重新整理試試"));
  }
};

load();
