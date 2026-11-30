// 揪可樂沙龍頁：職人＋免費課程。課程影片會員才看得到（沒登入只露封面），
// 職人的進階課程連到他在 classroo 的店，收費都在那邊，揪可樂不碰錢。
(() => {
  const $ = (id) => document.getElementById(id);
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const link = (className, text, href) => {
    const a = mk("a", className, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };

  /* ---------- 會員登入（LetMeUse） ---------- */
  const loadSdk = () =>
    new Promise((resolve) => {
      if (!window.letmeuse && !document.querySelector('script[src*="letmeuse.js"]')) {
        const s = document.createElement("script");
        s.src = "https://letmeuse.isnowfriend.com/letmeuse.js";
        Object.assign(s.dataset, { appId: "app_pkd334f_", theme: "light", accent: "#c1622f", locale: "zh", mode: "modal" });
        document.head.appendChild(s);
      }
      const started = Date.now();
      const tick = setInterval(() => {
        const sdk = window.letmeuse;
        if ((sdk && sdk.ready) || Date.now() - started > 8000) {
          clearInterval(tick);
          resolve(sdk && sdk.ready ? sdk : null);
        }
      }, 100);
    });
  let sdk = null;
  let member = false;
  const players = [];

  /* ---------- 職人：以人為本，一位職人一大塊，他的課放在他下面 ---------- */
  const mentorBlock = (m, courses) => {
    const block = mk("section", "sl-mentor");
    block.id = "mentor-" + m.id;
    const head = mk("div", "sl-mentor-head");
    const img = mk("img", "sl-avatar");
    img.src = m.avatar || "/logo-icon.png";
    img.alt = m.name;
    const body = mk("div", "sl-mentor-body");
    body.append(mk("span", "sl-role", m.role || "職人"), mk("h2", "sl-name", m.name));
    if (m.intro) body.appendChild(mk("p", "sl-intro", m.intro));
    const links = mk("div", "sl-links");
    if (m.youtube) links.appendChild(link("sl-link", "YouTube 頻道 →", m.youtube));
    if (m.classroo) links.appendChild(link("btn btn-primary sl-more", "進階課程 →", m.classroo));
    if (links.children.length) body.appendChild(links);
    head.append(img, body);
    block.appendChild(head);
    if (courses.length) {
      block.appendChild(mk("p", "sl-courses-h", `${m.name} 的免費課程`));
      const list = mk("div", "sl-courses");
      courses.forEach((c) => list.appendChild(courseBlock(c)));
      block.appendChild(list);
    }
    return block;
  };

  /* ---------- 課程：會員才看得到影片 ---------- */
  const renderPlayer = (box, course) => {
    box.textContent = "";
    if (member) {
      const frame = mk("iframe", "sl-frame");
      frame.src = `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(course.playlist)}`;
      frame.title = course.title;
      frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      frame.allowFullscreen = true;
      frame.loading = "lazy";
      box.appendChild(frame);
      return;
    }
    const cover = mk("img", "sl-cover");
    cover.src = `https://i.ytimg.com/vi/${course.cover}/hqdefault.jpg`;
    cover.alt = "";
    cover.loading = "lazy";
    const lock = mk("div", "sl-lock");
    lock.appendChild(mk("p", "po-gift-kicker", "會員免費看"));
    const btn = mk("button", "btn btn-primary", "登入就能免費看");
    btn.type = "button";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const s = sdk || (await loadSdk());
      btn.disabled = false;
      if (s) s.login();
    });
    lock.appendChild(btn);
    lock.appendChild(mk("p", "sl-lock-note", "沒有會員可以直接註冊，免費"));
    box.append(cover, lock);
  };

  const courseBlock = (c) => {
    const art = mk("article", "sl-course");
    art.id = "course-" + c.id;
    const box = mk("div", "sl-player");
    players.push({ box, course: c });
    renderPlayer(box, c);
    const body = mk("div", "sl-course-body");
    if (c.tag) body.appendChild(mk("span", "sl-tag", c.tag));
    body.appendChild(mk("h3", null, c.title));
    if (c.desc) body.appendChild(mk("p", null, c.desc));
    if (c.classroo) body.appendChild(link("btn btn-ghost sl-more", "進階課程 →", c.classroo));
    art.append(box, body);
    return art;
  };

  fetch("/api/salon")
    .then((r) => r.json())
    .then(({ mentors = [], courses = [] }) => {
      mentors.forEach((m) => $("sl-mentors").appendChild(mentorBlock(m, courses.filter((c) => c.mentor.id === m.id))));
      if (location.hash) {
        const target = document.querySelector(location.hash);
        if (target) target.scrollIntoView({ block: "start" });
      }
    })
    .catch(() => {});

  loadSdk().then((s) => {
    if (!s) return;
    sdk = s;
    const sync = (user) => {
      const next = Boolean(user);
      if (next === member) return;
      member = next;
      players.forEach((p) => renderPlayer(p.box, p.course));
    };
    sync(s.user);
    s.onAuthChange(sync);
  });
})();
