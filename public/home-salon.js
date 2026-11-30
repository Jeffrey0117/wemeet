// 首頁「揪可樂沙龍」：以人為本，一位職人一張（大頭貼、職人別、名字、一句話、幾門免費課），點了到沙龍頁他那一塊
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
    .then(({ mentors = [], courses = [] }) => {
      mentors.slice(0, 4).forEach((m) => {
        const count = courses.filter((c) => c.mentor.id === m.id).length;
        const a = mk("a", "hv-salon-person");
        a.href = "/salon#mentor-" + encodeURIComponent(m.id);
        const img = mk("img", "hv-salon-avatar");
        img.src = m.avatar || "/logo-icon.png";
        img.alt = m.name;
        img.loading = "lazy";
        a.append(img, mk("span", "hv-salon-role", m.role || "職人"), mk("h3", null, m.name));
        if (m.intro) a.appendChild(mk("p", "hv-salon-intro", m.intro));
        if (count) a.appendChild(mk("span", "hv-salon-count", `${count} 門免費課 →`));
        grid.appendChild(a);
      });
    })
    .catch(() => {});
})();
