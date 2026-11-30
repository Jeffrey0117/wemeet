// 首頁「揪可樂沙龍」：課程卡片（封面、免費標、課名、職人），點了到沙龍頁那門課
(() => {
  const grid = document.getElementById("hv-salon-grid");
  if (!grid) return;
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  fetch("/api/salon")
    .then((r) => r.json())
    .then(({ courses = [] }) => {
      courses.slice(0, 3).forEach((c) => {
        const a = mk("a", "hv-salon-card");
        a.href = "/salon#course-" + encodeURIComponent(c.id);
        const pic = mk("div", "hv-salon-pic");
        const img = mk("img");
        img.src = `https://i.ytimg.com/vi/${c.cover}/hqdefault.jpg`;
        img.alt = "";
        img.loading = "lazy";
        pic.append(img, mk("span", "hv-salon-tag", c.tag || "免費課程"));
        const by = mk("p", "hv-salon-by", `${c.mentor.name}・${c.mentor.role || "職人"}`);
        a.append(pic, mk("h3", null, c.title), by);
        grid.appendChild(a);
      });
    })
    .catch(() => {});
})();
