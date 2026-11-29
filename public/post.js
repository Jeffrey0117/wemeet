// 文章頁：markdown-lite 渲染 + 文末漏斗（下一場小聚、更多文章）
const $ = (id) => document.getElementById(id);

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

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/* 伺服器已經把文章畫好（給搜尋引擎、也不用等這支檔）；沒畫好才在這裡畫 */
const render = (post) => {
  if ($("po-body").children.length) return;
  const cat = post.category || "揪可樂誌";
  $("po-kicker").textContent = cat;
  $("po-kicker").href = "/blog?c=" + encodeURIComponent(cat);
  $("po-date").textContent = fmtDate(post.createdAt);
  $("po-title").textContent = post.title;
  if (post.cover) {
    $("po-cover").src = post.cover;
    $("po-cover-wrap").hidden = false;
  }
  $("po-body").innerHTML = renderMd(post.md || "");
};

/* 文末：下一場開放報名的小聚 */
const loadNextEvent = async () => {
  try {
    const res = await fetch("/api/events");
    const { events = [] } = await res.json();
    const next = events.find((e) => !e.past && e.status === "open");
    if (!next) return;
    const d = new Date(next.date + "T00:00:00");
    const when = Number.isNaN(d.getTime()) ? next.date : `${d.getMonth() + 1}/${d.getDate()}（週${WEEKDAYS[d.getDay()]}）`;
    const card = $("po-next-card");
    const link = el("a", "po-next-link");
    link.href = "/e/" + encodeURIComponent(next.id);
    link.appendChild(el("b", null, next.title));
    link.appendChild(el("span", null, `${when}・${next.time || ""}`));
    card.appendChild(link);
    const btn = el("a", "btn btn-primary", "看活動・報名 →");
    btn.href = "/e/" + encodeURIComponent(next.id);
    card.appendChild(btn);
    $("po-next").hidden = false;
  } catch (err) {}
};


/* 文章結束：相關文章（同分類優先，再補最新的），最多 3 篇 */
const loadMore = async (post) => {
  try {
    const { posts = [] } = await (await fetch("/api/posts")).json();
    const others = posts.filter((p) => p.slug !== post.slug);
    const picks = [
      ...others.filter((p) => p.category && p.category === post.category),
      ...others.filter((p) => !p.category || p.category !== post.category),
    ].slice(0, 3);
    if (!picks.length) return;
    const grid = $("po-more-grid");
    picks.forEach((p) => {
      const card = el("a", "po-more-card");
      card.href = "/blog/" + encodeURIComponent(p.slug);
      if (p.cover) {
        const img = el("img", "po-more-img");
        img.src = p.cover;
        img.alt = "";
        img.loading = "lazy";
        card.appendChild(img);
      }
      const body = el("div", "po-more-body");
      body.appendChild(el("p", "po-more-name", p.title));
      body.appendChild(el("p", "po-more-meta", `Jeffrey・${fmtDate(p.createdAt)}`));
      card.appendChild(body);
      grid.appendChild(card);
    });
    $("po-more").hidden = false;
  } catch (err) {}
};

if (window.__POST__) {
  render(window.__POST__);
  loadNextEvent();
  loadMore(window.__POST__);
} else {
  location.href = "/blog";
}

/* [[揭密]] 的表格：每次隨機藏兩列，點那一列打開 */
document.querySelectorAll(".po-table--reveal tbody").forEach((tbody) => {
  const rows = Array.from(tbody.rows);
  for (let i = rows.length - 1; i > 0; i -= 1) {
    const r = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[r]] = [rows[r], rows[i]];
  }
  rows.slice(0, 2).forEach((row) => row.classList.add("is-hidden"));
});
document.addEventListener("click", (e) => {
  const row = e.target.closest && e.target.closest(".po-table--reveal tbody tr.is-hidden");
  if (row) row.classList.remove("is-hidden");
});
