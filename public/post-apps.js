// 文章裡的 [[作品]]：Jeffrey 的作品清單（logo＋名字＋一句話）。
// 資料來自作品站自動產生的 apps.json，那邊有新作品這裡就跟著有，不用手抄。
(() => {
  const slot = document.querySelector("[data-apps]");
  if (!slot) return;
  const SITE = "https://jeffrey0117.github.io/jeffrey-apps/";
  const SHOW = 10;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  fetch(SITE + "apps.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((apps) => {
      const list = (Array.isArray(apps) ? apps : []).filter((a) => a.blurb && a.logo);
      if (!list.length) return;
      const grid = mk("div", "po-apps-grid");
      list.slice(0, SHOW).forEach((a) => {
        const row = mk("a", "po-app");
        row.href = a.page;
        row.target = "_blank";
        row.rel = "noopener";
        const icon = mk("span", "po-app-icon");
        const img = mk("img");
        img.src = a.logo;
        img.alt = "";
        img.loading = "lazy";
        img.width = 40;
        img.height = 40;
        icon.appendChild(img);
        const text = mk("span", "po-app-text");
        text.append(mk("b", null, a.name), mk("span", null, a.blurb));
        row.append(icon, text);
        grid.appendChild(row);
      });
      const more = mk("a", "po-apps-more", `看全部 ${list.length} 個作品 →`);
      more.href = SITE + "work/";
      more.target = "_blank";
      more.rel = "noopener";
      slot.append(grid, more);
      slot.hidden = false;
    })
    .catch(() => {});
})();
