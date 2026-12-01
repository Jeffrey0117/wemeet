// 揪可樂誌：文章列表（雜誌排法：最新一篇整寬大卡，其他兩篇一排；圖 → 頭像/日期/分類 → 粗標題 → 摘要）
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
  const row = el("div", "mg-meta");
  const who = el("span", "mg-who");
  const av = el("img", "mg-avatar");
  av.src = "/media/jeffrey.jpg";
  av.alt = "";
  who.append(av, el("span", null, "Jeffrey"));
  row.append(who, el("span", null, fmtDate(p.createdAt)));
  if (p.category) {
    const cat = el("a", "mg-cat", p.category);
    cat.href = "/blog?c=" + encodeURIComponent(p.category);
    row.appendChild(cat);
  }
  return row;
};

// 沒有封面的文章：用品牌色塊＋logo 頂著，網格不會缺一格
const coverBox = (p, url, eager) => {
  const link = el("a", "mg-cover");
  link.href = url;
  if (p.cover) {
    const img = el("img");
    img.src = p.cover;
    img.alt = p.title;
    if (!eager) img.loading = "lazy";
    link.appendChild(img);
  } else {
    link.classList.add("mg-cover--blank");
    const logo = el("img", "mg-cover-logo");
    logo.src = "/logo.png";
    logo.alt = "";
    link.appendChild(logo);
  }
  return link;
};

const postItem = (p, featured) => {
  const url = "/blog/" + encodeURIComponent(p.slug);
  const item = el("article", featured ? "mg-card mg-card--hero" : "mg-card");
  item.appendChild(coverBox(p, url, featured));
  const body = el("div", "mg-body");
  body.appendChild(metaRow(p));
  const h = el("h2", "mg-title");
  const titleLink = el("a", null, p.title);
  titleLink.href = url;
  h.appendChild(titleLink);
  body.appendChild(h);
  if (p.excerpt) body.appendChild(el("p", "mg-excerpt", p.excerpt));
  item.appendChild(body);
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
    const [first, ...rest] = shown;
    list.appendChild(postItem(first, true));
    if (rest.length) {
      const grid = el("div", "mg-grid");
      rest.forEach((p) => grid.appendChild(postItem(p, false)));
      list.appendChild(grid);
    }
  } catch (err) {
    list.textContent = "";
    list.appendChild(el("p", "bl-empty", "載入失敗，重新整理試試"));
  }
};

load();
