// 文章裡的 [[Quickky]]：把 Jeffrey 的 Quickky（嵌入版）整塊放進來，會員才解鎖。
// 沒登入：只露上半部（頭貼、名字、卡片數、第一張卡），下面漸層蓋住＋「登入就能看完整的我」。
// 登入：整張展開，高度跟著 Quickky 回報的長；點卡片在彈窗開。
(() => {
  const slot = document.querySelector("[data-quickky]");
  if (!slot) return;
  const PEEK = 470;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const frame = mk("iframe", "po-qk-frame");
  frame.title = "Jeffrey 的 Quickky";
  frame.setAttribute("scrolling", "no");
  frame.style.height = PEEK + "px";
  const lock = mk("div", "po-qk-lock");
  lock.appendChild(mk("p", "po-gift-kicker", "會員限定"));
  lock.appendChild(mk("p", "po-qk-lock-text", "加入會員，看創辦人完整的 Quickky"));
  const btn = mk("button", "btn btn-primary btn-shine shine-once", "登入就能看完整的我");
  btn.type = "button";
  lock.appendChild(btn);
  const peek = mk("div", "po-qk-peek");
  peek.append(frame, mk("div", "po-qk-fade"));
  slot.append(peek, lock);
  slot.classList.add("is-locked");

  const dialog = document.getElementById("qk-card-dialog");
  const cardFrame = document.getElementById("qk-card-frame");
  let origin = "";
  let unlocked = false;
  let lastHeight = PEEK;

  const unlock = () => {
    unlocked = true;
    slot.classList.remove("is-locked");
    lock.remove();
    peek.querySelector(".po-qk-fade").remove();
    frame.style.height = lastHeight + "px";
  };

  window.addEventListener("message", (e) => {
    if (!origin || e.origin !== origin || !e.data || typeof e.data !== "object") return;
    if (e.data.type === "quickky:height" && e.data.h > 0) {
      lastHeight = Math.ceil(e.data.h);
      if (unlocked) frame.style.height = lastHeight + "px";
    }
    if (unlocked && e.data.type === "quickky:open" && typeof e.data.url === "string" && e.data.url.startsWith(origin + "/")) {
      cardFrame.src = e.data.url;
      if (dialog && dialog.showModal) dialog.showModal();
      else window.open(e.data.url, "_blank", "noopener");
    }
  });

  if (dialog) {
    const close = () => {
      dialog.close();
      cardFrame.src = "about:blank";
    };
    dialog.querySelector("[data-close]").addEventListener("click", close);
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) close();
    });
  }

  /* 會員登入（LetMeUse）：別的腳本載過就共用 */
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

  fetch("/api/about")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !data.quickkyUrl) {
        slot.remove();
        return;
      }
      origin = new URL(data.quickkyUrl).origin;
      frame.src = data.quickkyUrl + (data.quickkyUrl.includes("?") ? "&" : "?") + "embed=1";
      slot.hidden = false;
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => {
          if (!entries.some((x) => x.isIntersecting)) return;
          io.disconnect();
          btn.classList.add("shine-on");
        }, { threshold: 0.6 });
        io.observe(btn);
      }
    })
    .catch(() => slot.remove());

  loadSdk().then((sdk) => {
    if (!sdk) return;
    if (sdk.user) unlock();
    sdk.onAuthChange((user) => {
      if (user && !unlocked) unlock();
    });
    btn.addEventListener("click", () => sdk.login());
  });
})();
