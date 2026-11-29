// 文章底下的「會員免費領」：沒登入先登入（LetMeUse），登入後跟伺服器拿內容畫出來。
(() => {
  const post = window.__POST__;
  const box = document.getElementById("po-gift");
  if (!post || !post.giftTitle || !box) return;
  const btn = document.getElementById("po-gift-btn");
  const msg = document.getElementById("po-gift-msg");
  const body = document.getElementById("po-gift-body");
  const outline = document.getElementById("po-gift-outline");
  const lock = document.getElementById("po-gift-lock");
  document.getElementById("po-gift-title").textContent = post.giftTitle;
  (post.giftOutline || []).forEach((h) => {
    const li = document.createElement("li");
    li.textContent = h;
    outline.appendChild(li);
  });
  outline.hidden = !outline.children.length;
  box.hidden = false;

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

  const claim = async (sdk) => {
    const res = await fetch("/api/posts/" + encodeURIComponent(post.slug) + "/gift", {
      headers: { Authorization: "Bearer " + sdk.getToken() },
    });
    const out = await res.json().catch(() => ({}));
    if (out.needLogin) {
      sdk.login();
      throw new Error("登入後再按一次就能領");
    }
    if (!res.ok) throw new Error(out.error || "沒領到，再試一次");
    body.innerHTML = renderMd(out.md || "");
    body.hidden = false;
    btn.hidden = true;
    lock.hidden = true;
    outline.hidden = true;
    box.classList.add("is-open");
    msg.textContent = "";
  };

  const showUser = (user) => {
    btn.textContent = user ? "打開" : "登入，免費領取";
  };

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const sdk = await loadSdk();
      if (!sdk) throw new Error("會員系統連不上，晚點再試");
      if (!sdk.user) {
        msg.textContent = "登入後就會自動打開。";
        sdk.login();
        return;
      }
      await claim(sdk);
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  /* 捲到附近才載入登入 SDK；已經登入的人自動打開 */
  const start = () =>
    loadSdk().then((sdk) => {
      if (!sdk) return;
      showUser(sdk.user);
      if (sdk.user) claim(sdk).catch(() => {});
      sdk.onAuthChange((user) => {
        showUser(user);
        if (user && body.hidden) claim(sdk).catch((err) => { msg.textContent = err.message; });
      });
    });
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      io.disconnect();
      start();
    }, { rootMargin: "600px 0px" });
    io.observe(box);
  } else {
    start();
  }
})();
