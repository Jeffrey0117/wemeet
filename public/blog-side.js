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
  meLink.href = "/about";
  aboutBtns.append(eventsLink, meLink);
  aboutBody.appendChild(aboutBtns);
  about.appendChild(aboutBody);

  /* ---------- 學無名小站：背景音樂、人氣統計、誰來我家 ---------- */
  const SONG = { id: "m7d4HgGp30s", title: "頑童MJ116【速命道 Red Line】" };

  // 故意做舊：銀色面板、綠字液晶跑馬燈、凹槽進度條、方塊按鈕
  const music = box("背景音樂");
  const player = mk("div", "wr-player");
  const lcd = mk("div", "wr-lcd");
  const marquee = mk("div", "wr-marquee");
  // 沒播放：歌名定住＋（未播放）；播放中：跑馬燈
  marquee.appendChild(mk("span", "wr-idle", `♪ ${SONG.title}（未播放）`));
  marquee.appendChild(mk("span", "wr-run", `♪ ${SONG.title}　　♪ ${SONG.title}　　`));
  lcd.appendChild(marquee);
  const controls = mk("div", "wr-controls");
  const playBtn = mk("button", "wr-play", "▶");
  playBtn.type = "button";
  playBtn.setAttribute("aria-label", "播放");
  const stopBtn = mk("button", "wr-play", "■");
  stopBtn.type = "button";
  stopBtn.setAttribute("aria-label", "停止");
  const curTime = mk("span", "wr-time", "00:00");
  const bar = mk("div", "wr-bar");
  const fill = mk("div", "wr-bar-fill");
  bar.appendChild(fill);
  const durTime = mk("span", "wr-time", "00:00");
  controls.append(playBtn, stopBtn, curTime, bar, durTime);
  player.append(lcd, controls);
  const fmt = (s) => {
    const t = Math.max(0, Math.floor(s || 0));
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };
  setInterval(() => {
    if (!yt || !yt.getDuration) return;
    const dur = yt.getDuration() || 0;
    const cur = yt.getCurrentTime() || 0;
    fill.style.width = dur ? `${Math.min(100, (cur / dur) * 100)}%` : "0%";
    curTime.textContent = fmt(cur);
    durTime.textContent = fmt(dur);
  }, 500);
  bar.addEventListener("click", (e) => {
    if (!yt || !yt.getDuration) return;
    const r = bar.getBoundingClientRect();
    yt.seekTo(((e.clientX - r.left) / r.width) * yt.getDuration(), true);
  });
  stopBtn.addEventListener("click", () => {
    if (!yt) return;
    yt.pauseVideo();
    yt.seekTo(0, true);
  });
  // 播放器本人藏起來（YouTube 會把裡面那格換成 iframe，所以外面多包一層）
  const ytHost = mk("div", "wr-yt");
  const ytTarget = mk("div");
  ytTarget.id = "wr-yt";
  ytHost.appendChild(ytTarget);
  music.append(player, ytHost);

  let yt = null;
  let playing = false;
  const setPlaying = (on) => {
    playing = on;
    playBtn.textContent = on ? "❚❚" : "▶";
    playBtn.setAttribute("aria-label", on ? "暫停" : "播放");
    player.classList.toggle("is-playing", on);
  };
  // 第一次按播放才載入 YouTube（不拖慢頁面，瀏覽器也不准沒按就放有聲音的）
  const loadYt = () =>
    new Promise((resolve) => {
      if (window.YT && window.YT.Player) return resolve();
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prev) prev();
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  playBtn.addEventListener("click", async () => {
    if (yt) {
      if (playing) yt.pauseVideo();
      else yt.playVideo();
      return;
    }
    playBtn.disabled = true;
    await loadYt();
    yt = new window.YT.Player("wr-yt", {
      width: 1,
      height: 1,
      videoId: SONG.id,
      playerVars: { autoplay: 1, loop: 1, playlist: SONG.id, playsinline: 1 },
      events: {
        onReady: (e) => {
          playBtn.disabled = false;
          e.target.playVideo();
        },
        onStateChange: (e) => setPlaying(e.data === 1),
      },
    });
  });

  const stats = box("人氣統計");
  const statsBody = mk("div", "wr-stats");
  const todayNum = mk("b", null, "—");
  const totalNum = mk("b", null, "—");
  const statLine = (label, num) => {
    const p = mk("p");
    p.append(mk("span", null, label), num);
    return p;
  };
  statsBody.append(statLine("今日人氣", todayNum), statLine("累積人氣", totalNum));
  stats.appendChild(statsBody);
  // 同一次瀏覽只算一次（換頁不重算）
  const counted = sessionStorage.getItem("wemeet_hit") === "1";
  fetch("/api/hits", counted ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d) return;
      sessionStorage.setItem("wemeet_hit", "1");
      todayNum.textContent = Number(d.today).toLocaleString();
      totalNum.textContent = Number(d.total).toLocaleString();
    })
    .catch(() => {});

  // 誰來我家：標題滑過去有小卡解釋無名小站，點了到介紹本站設計的文章
  const ABOUT_WRETCH = "/blog/site-design";
  const visitors = box("誰來我家");
  visitors.hidden = true;
  const vTitle = visitors.querySelector(".bj-box-title");
  vTitle.textContent = "";
  const vLink = mk("a", "wr-title-link", "誰來我家 ⓘ");
  vLink.href = ABOUT_WRETCH;
  const vCard = mk("span", "wr-hovercard");
  vCard.append(
    mk("b", null, "向無名小站致敬"),
    mk("span", null, "無名小站是 2000 年代台灣最多人用的部落格。「誰來我家」秀出來逛的人，背景音樂、人氣統計，都是當年的經典。"),
    mk("em", null, "點我看這個網站的設計概念 →")
  );
  vLink.appendChild(vCard);
  vTitle.appendChild(vLink);
  const faces = mk("div", "wr-faces");
  visitors.appendChild(faces);
  const HIDE_FACES = ["低調貓", "echo", "十元", "彤", "cheerio"];
  fetch("/api/wall")
    .then((r) => r.json())
    .then(({ wall = [] }) => {
      const list = wall
        .filter((m) => m.avatarUrl && !HIDE_FACES.includes(String(m.nickname || "").trim().toLowerCase()))
        .slice(0, 12);
      list.forEach((m) => {
        const a = mk("a", "wr-face");
        a.href = m.quickkyUrl;
        a.target = "_blank";
        a.rel = "noopener";
        a.title = m.nickname || "";
        const img = mk("img");
        img.src = m.avatarUrl;
        img.alt = m.nickname || "";
        img.loading = "lazy";
        a.append(img, mk("span", null, m.nickname || ""));
        faces.appendChild(a);
      });
      visitors.hidden = !list.length;
    })
    .catch(() => {});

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

  // 側欄順序：關於、下一場、最新文章、誰來我家、背景音樂、人氣統計、文章分類
  [about, nextBox, latestBox, visitors, music, stats, catBox].forEach((b) => side.appendChild(b));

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
