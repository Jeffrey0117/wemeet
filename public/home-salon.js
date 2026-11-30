// 首頁「揪可樂沙龍」：只放職人的頭貼和名字，想知道更多的自己點進沙龍頁他那一塊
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
    .then(({ mentors = [] }) => {
      mentors.slice(0, 8).forEach((m) => {
        const a = mk("a", "hv-salon-person");
        a.href = "/salon#mentor-" + encodeURIComponent(m.id);
        const img = mk("img", "hv-salon-avatar");
        img.src = m.avatar || "/logo-icon.png";
        img.alt = m.name;
        img.loading = "lazy";
        a.append(img, mk("h3", null, m.name));
        grid.appendChild(a);
      });
    })
    .catch(() => {});
})();
