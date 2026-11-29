// 揪可樂誌側欄（列表頁、文章頁共用）：關於、下一場小聚、最新文章、分類
(() => {
  const side = document.getElementById("bj-side");
  if (!side) return;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
  const currentSlug = (location.pathname.match(/^\/blog\/([a-z0-9-]+)/) || [])[1] || "";

  /* 文章頁：側欄精簡、跟著捲（文字卡＋分類標籤）；最新文章改在文末「相關文章」 */
  if (currentSlug) {
    side.classList.add("bj-side--post");
    const head = (text) => side.appendChild(mk("h2", "bj-side-h", text));
    const card = (href, title, desc, tag) => {
      const a = mk("a", "bj-card");
      a.href = href;
      a.appendChild(mk("b", null, title));
      if (desc) a.appendChild(mk("p", null, desc));
      if (tag) a.appendChild(mk("span", "bj-card-tag", tag));
      return a;
    };
    head("一起來小聚");
    const cards = mk("div", "bj-cards");
    cards.appendChild(card("/", "Chill Club 揪可樂", "台中第一的質感小聚。一場 8 個人，一個人來也沒差。", "台中小聚"));
    side.appendChild(cards);
    fetch("/api/events")
      .then((r) => r.json())
      .then(({ events = [] }) => {
        const next = events.find((e) => !e.past && e.status === "open");
        if (!next) return;
        const d = new Date(next.date + "T00:00:00");
        const when = Number.isNaN(d.getTime()) ? next.date : `${d.getMonth() + 1}/${d.getDate()}（週${WEEK[d.getDay()]}）`;
        cards.insertBefore(card("/e/" + encodeURIComponent(next.id), next.title, `${when}・${next.time || ""}`, "下一場小聚"), cards.firstChild);
      })
      .catch(() => {});
    fetch("/api/posts")
      .then((r) => r.json())
      .then(({ posts = [] }) => {
        const cats = [...new Set(posts.map((p) => p.category).filter(Boolean))];
        if (!cats.length) return;
        head("文章分類");
        const pills = mk("div", "bj-pills");
        cats.forEach((c) => {
          const a = mk("a", null, c);
          a.href = "/blog?c=" + encodeURIComponent(c);
          pills.appendChild(a);
        });
        side.appendChild(pills);
      })
      .catch(() => {});
    return;
  }

  const box = (title) => {
    const wrap = mk("section", "bj-box");
    wrap.appendChild(mk("h2", "bj-box-title", title));
    side.appendChild(wrap);
    return wrap;
  };

  const about = box("關於揪可樂");
  const aboutBody = mk("div", "bj-about");
  const logo = mk("img", "bj-about-logo");
  logo.src = "/logo.png";
  logo.alt = "Chill Club 揪可樂";
  logo.loading = "lazy";
  aboutBody.appendChild(logo);
  aboutBody.appendChild(mk("p", null, "嗨，我是揪編 Jeffrey。在台中辦一場 8 個人左右的小聚：讀書會、英文聊天、創業小聚、桌遊吃飯。"));
  aboutBody.appendChild(mk("p", null, "就算是 i 人，也能揪在一起快樂。"));
  const aboutLink = mk("a", "bj-btn", "看最近的小聚 →");
  aboutLink.href = "/#events";
  aboutBody.appendChild(aboutLink);
  about.appendChild(aboutBody);

  const nextBox = box("下一場小聚");
  nextBox.hidden = true;
  const latestBox = box("最新文章");
  latestBox.hidden = true;
  const catBox = box("文章分類");
  catBox.hidden = true;

  const loadNext = async () => {
    const res = await fetch("/api/events");
    const { events = [] } = await res.json();
    const next = events.find((e) => !e.past && e.status === "open");
    if (!next) return;
    const d = new Date(next.date + "T00:00:00");
    const when = Number.isNaN(d.getTime()) ? next.date : `${d.getMonth() + 1}/${d.getDate()}（週${WEEK[d.getDay()]}）`;
    const a = mk("a", "bj-next");
    a.href = "/e/" + encodeURIComponent(next.id);
    a.appendChild(mk("b", null, next.title));
    a.appendChild(mk("span", null, `${when}・${next.time || ""}`));
    if (next.location) a.appendChild(mk("span", null, next.location));
    a.appendChild(mk("em", "bj-btn", "看活動・報名 →"));
    nextBox.appendChild(a);
    nextBox.hidden = false;
  };

  const loadPosts = async () => {
    const res = await fetch("/api/posts");
    const { posts = [] } = await res.json();
    const latest = posts.filter((p) => p.slug !== currentSlug).slice(0, 5);
    latest.forEach((p) => {
      const a = mk("a", "bj-latest");
      a.href = "/blog/" + encodeURIComponent(p.slug);
      if (p.cover) {
        const img = mk("img");
        img.src = p.cover;
        img.alt = "";
        img.loading = "lazy";
        a.appendChild(img);
      }
      a.appendChild(mk("span", null, p.title));
      latestBox.appendChild(a);
    });
    latestBox.hidden = !latest.length;

    const cats = [...new Set(posts.map((p) => p.category).filter(Boolean))];
    const list = mk("div", "bj-cats");
    cats.forEach((c) => {
      const a = mk("a", null, c);
      a.href = "/blog?c=" + encodeURIComponent(c);
      list.appendChild(a);
    });
    catBox.appendChild(list);
    catBox.hidden = !cats.length;
  };

  loadNext().catch(() => {});
  loadPosts().catch(() => {});
})();
