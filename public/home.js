// 首頁：近期小聚卡片、數字
(() => {
  const $ = (id) => document.getElementById(id);
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
  const COVERS = {
    book: "/media/album-book-cover.webp",
    english: "/media/album-eng-cover.webp",
    biz: "/media/album-ai-cover.webp",
    hike: "/media/scene2-cover.webp",
    vibe: "/media/album-game-cover.webp",
  };

  // 用場次 id 開頭挑最像那一場的照片，挑不到再看類型
  const BY_PREFIX = [
    ["bbq", "/media/album-bbq-cover.webp"],
    ["adhd", "/media/album-adhd2-cover.webp"],
    ["game", "/media/album-game-cover.webp"],
    ["ai", "/media/album-ai-cover.webp"],
    ["biz", "/media/album-ai-cover.webp"],
    ["eng", "/media/album-eng-cover.webp"],
    ["vibe", "/media/album-eng-cover.webp"],
    ["work", "/media/scene1-cover.webp"],
  ];
  const coverFor = (e) => {
    const hit = BY_PREFIX.find(([p]) => String(e.id).startsWith(p + "-"));
    return hit ? hit[1] : COVERS[e.type] || COVERS.vibe;
  };

  const when = (e) => {
    const d = new Date(e.date + "T00:00:00");
    if (Number.isNaN(d.getTime())) return e.date || "";
    return `${d.getMonth() + 1}/${d.getDate()}（週${WEEK[d.getDay()]}）`;
  };

  const card = (e, ended) => {
    const a = mk("a", "hv-ev" + (ended ? " hv-ev-ended" : ""));
    a.href = "/e/" + encodeURIComponent(e.id);
    // 開放中的場次：不放照片，直接一塊「開放報名中」；結束的才放現場照
    if (ended) {
      const img = mk("img");
      img.src = coverFor(e);
      img.alt = "";
      img.loading = "lazy";
      a.appendChild(img);
    } else {
      const open = mk("div", "hv-ev-open");
      open.appendChild(mk("span", "hv-ev-open-date", when(e)));
      open.appendChild(mk("strong", null, "開放報名中"));
      a.appendChild(open);
    }
    const body = mk("div", "hv-ev-body");
    body.appendChild(mk("p", "hv-ev-when", ended ? `${when(e)}・已結束` : `${when(e)}・${e.time || ""}`));
    body.appendChild(mk("h3", null, e.title));
    if (e.location) body.appendChild(mk("p", "hv-ev-where", e.location));
    const fee = e.fee ? `${e.fee} 元` : "免報名費";
    body.appendChild(mk("p", "hv-ev-fee", ended ? "看看那天怎麼過的 →" : `${fee}・報名 →`));
    a.appendChild(body);
    return a;
  };

  const loadEvents = async () => {
    const list = $("ev-list");
    const res = await fetch("/api/events");
    const { events = [] } = await res.json();
    const upcoming = events.filter((e) => !e.past && e.status === "open");
    if (upcoming.length) {
      upcoming.slice(0, 3).forEach((e) => list.appendChild(card(e, false)));
      return;
    }
    $("ev-sub").textContent = "下一場正在準備中，先看看最近辦過的。";
    events
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 3)
      .forEach((e) => list.appendChild(card(e, true)));
  };

  const loadStats = async () => {
    const res = await fetch("/api/pulse");
    const p = await res.json();
    if (p.eventsHeld) $("st-events").textContent = p.eventsHeld.toLocaleString();
    if (p.attendees) $("st-people").textContent = p.attendees.toLocaleString() + "+";
    if (p.threadsViews) $("st-views").textContent = p.threadsViews.toLocaleString();
  };

  loadEvents().catch(() => {});
  loadStats().catch(() => {});
})();
