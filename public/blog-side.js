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


  const box = (title) => {
    const wrap = mk("section", "bj-box");
    wrap.appendChild(mk("h2", "bj-box-title", title));
    side.appendChild(wrap);
    return wrap;
  };

  const about = box("關於揪可樂");
  const aboutBody = mk("div", "bj-about");
  const avatar = mk("img", "bj-about-logo");
  avatar.src = "/media/jeffrey.jpg?v=2";
  avatar.alt = "Jeffrey";
  avatar.loading = "lazy";
  aboutBody.appendChild(avatar);
  aboutBody.appendChild(mk("p", "bj-about-lead", "揪可樂，台中第一質感小聚。"));
  aboutBody.appendChild(mk("p", null, "嗨，我是 Jeffrey，從台北來台中的揪可樂創辦人。"));
  aboutBody.appendChild(mk("p", null, "就算是 i 人，也能揪在一起快樂。"));
  aboutBody.appendChild(mk("p", null, "這個網站記錄所有揪可樂的過程。"));
  const aboutBtns = mk("div", "bj-about-btns");
  const eventsLink = mk("a", "bj-btn", "看最近的小聚 →");
  eventsLink.href = "/#events";
  const meLink = mk("a", "bj-btn bj-btn-ghost", "關於我");
  meLink.href = "/#founder";
  aboutBtns.append(eventsLink, meLink);
  aboutBody.appendChild(aboutBtns);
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

  /* 跟著捲：側欄比畫面高時，捲到側欄底就停住（底部對齊畫面）；比畫面矮就貼在選單下面 */
  const NAV = 84;
  const pin = () => {
    if (window.innerWidth <= 880) {
      side.style.top = "";
      return;
    }
    side.style.top = Math.min(NAV, window.innerHeight - side.offsetHeight - 24) + "px";
  };
  side.classList.add("bj-side--pin");
  window.addEventListener("resize", pin);
  new ResizeObserver(pin).observe(side);
  pin();
})();
