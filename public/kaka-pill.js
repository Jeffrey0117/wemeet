// 數字條：● 揪可樂近 30 天｜N 位揪咖｜N 張名片｜N 場小聚（放在有 data-kk-pill 的地方）
(() => {
  const slots = document.querySelectorAll("[data-kk-pill]");
  if (!slots.length) return;
  const ICONS = {
    people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M13 10h5M13 14h3"/>',
    cup: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
  };
  const icon = (name) =>
    `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  const item = (name, n, label) => `<span class="kk-pill-item">${icon(name)}<b>${Number(n).toLocaleString("zh-TW")}</b> ${label}</span>`;

  fetch("/api/kaka-stats")
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => {
      if (!s || !s.kakas) return;
      const html =
        '<span class="kk-pill-live"><i></i>揪可樂</span>' +
        item("people", s.kakas, "位揪咖") +
        (s.cards ? item("card", s.cards, "張名片") : "") +
        (s.events30 ? item("cup", s.events30, "場小聚（近 30 天）") : "");
      slots.forEach((slot) => {
        slot.innerHTML = html;
        slot.hidden = false;
      });
    })
    .catch(() => {});
})();
