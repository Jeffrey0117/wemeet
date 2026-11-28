// 首頁「投稿給揪可樂」：會員才能投。捲到附近才載入 LetMeUse 登入；下面刊出選中的稿。
(() => {
  const MIN = 20;
  const DRAFT_KEY = "wemeet_submit_draft";
  const section = document.getElementById("mailbox");
  const form = document.getElementById("mail-form");
  const wall = document.getElementById("mail-wall");
  const msg = document.getElementById("mail-msg");
  const count = document.getElementById("mail-count");
  const who = document.getElementById("mail-who");
  if (!section || !form || !wall) return;
  const letter = form.elements.q;
  const btn = form.querySelector("button[type=submit]");

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const say = (text, ok) => {
    msg.textContent = text;
    msg.className = "hv-mail-msg " + (ok ? "is-ok" : "is-err");
  };

  /* ---------- 會員登入（LetMeUse，用到才載入） ---------- */
  let sdkPromise = null;
  const loadSdk = () => {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve) => {
      if (!window.letmeuse) {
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
    return sdkPromise;
  };

  const showUser = (user) => {
    btn.textContent = user ? "投稿" : "登入會員後投稿";
    who.textContent = user ? `以會員「${user.name || user.email || "你"}」的身分投稿` : "會員才能投稿，登入只要幾秒";
  };

  const watchLogin = (sdk) => {
    if (!sdk) return;
    showUser(sdk.user);
    sdk.onAuthChange((user) => {
      showUser(user);
      if (user && !letter.value) letter.value = sessionStorage.getItem(DRAFT_KEY) || "";
      updateCount();
    });
  };

  /* ---------- 字數 ---------- */
  const updateCount = () => {
    const n = letter.value.trim().length;
    count.textContent = n < MIN ? `還差 ${MIN - n} 個字` : `${n} 字`;
    count.classList.toggle("is-ok", n >= MIN);
  };
  letter.addEventListener("input", () => {
    updateCount();
    sessionStorage.setItem(DRAFT_KEY, letter.value);
  });

  /* ---------- 刊出的稿 ---------- */
  const note = (item) => {
    const card = mk("article", "hv-note");
    if (item.topic) card.appendChild(mk("p", "hv-note-topic", item.topic));
    card.appendChild(mk("p", "hv-note-q", item.q));
    card.appendChild(mk("p", "hv-note-who", "— " + item.nick));
    const a = mk("p", "hv-note-a");
    a.append(mk("b", null, "揪可樂回應"), document.createTextNode(item.answer));
    card.appendChild(a);
    return card;
  };
  const loadWall = async () => {
    const { items = [] } = await (await fetch("/api/mailbox")).json();
    wall.textContent = "";
    items.forEach((it) => wall.appendChild(note(it)));
    wall.hidden = items.length === 0;
  };

  /* ---------- 投稿 ---------- */
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    try {
      const sdk = await loadSdk();
      if (!sdk) throw new Error("會員系統連不上，晚點再試");
      if (!sdk.user) {
        sessionStorage.setItem(DRAFT_KEY, letter.value);
        say("登入後再按一次投稿，你寫的字會留著。", true);
        sdk.login();
        return;
      }
      if (letter.value.trim().length < MIN) throw new Error(`再多寫一點，至少 ${MIN} 個字`);
      const res = await fetch("/api/mailbox", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + sdk.getToken() },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const out = await res.json().catch(() => ({}));
      if (out.needLogin) {
        sdk.login();
        throw new Error("登入過期了，重新登入後再按一次");
      }
      if (!res.ok) throw new Error(out.error || "沒投出去，再試一次");
      form.reset();
      sessionStorage.removeItem(DRAFT_KEY);
      updateCount();
      say("投稿成功，謝謝你！選中的會刊在這裡。", true);
    } catch (err) {
      say(err.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  /* 捲到附近才載入登入 SDK，不拖慢首頁 */
  const start = () => loadSdk().then(watchLogin);
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      io.disconnect();
      start();
    }, { rootMargin: "800px 0px" });
    io.observe(section);
  } else {
    start();
  }
  letter.addEventListener("focus", start, { once: true });

  showUser(null);
  updateCount();
  loadWall().catch(() => { wall.hidden = true; });
})();
