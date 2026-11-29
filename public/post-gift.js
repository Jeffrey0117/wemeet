// 文章裡的「我要下載」→ 筆記彈窗。
// 沒登入：給看標題＋馬賽克，按「登入就能下載」（沒會員可以註冊）→ 登入完直接寄。
// 已登入：直接寄到會員中心的信箱，彈窗換成「已經寄到你的會員信箱」＋「點我去信箱」。
(() => {
  const post = window.__POST__;
  const openers = Array.from(document.querySelectorAll("[data-gift-open]"));
  const dialog = document.getElementById("gift-dialog");
  if (!post || !post.giftTitle || !dialog) {
    openers.forEach((b) => b.closest(".po-cta")?.remove());
    return;
  }
  const btn = document.getElementById("gd-btn");
  const msg = document.getElementById("gd-msg");
  document.getElementById("gd-title").textContent = post.giftTitle;

  const showSent = () => {
    document.getElementById("gd-kicker").textContent = "已寄出";
    document.getElementById("gd-sent").hidden = false;
    btn.hidden = true;
    document.getElementById("gd-inbox").hidden = false;
    msg.textContent = "";
  };
  const open = () => {
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
  };
  dialog.querySelector("[data-gift-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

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

  let wantClaim = false;
  // 登入視窗要蓋在最上面：先關掉彈窗，登入完再打開
  const goLogin = (sdk) => {
    wantClaim = true;
    dialog.close();
    sdk.login();
  };

  const claim = async (sdk) => {
    const res = await fetch("/api/posts/" + encodeURIComponent(post.slug) + "/gift", {
      method: "POST",
      headers: { Authorization: "Bearer " + sdk.getToken() },
    });
    const out = await res.json().catch(() => ({}));
    if (out.needLogin) return goLogin(sdk);
    if (!res.ok) throw new Error(out.error || "沒寄出去，再試一次");
    showSent();
    open();
  };

  const run = async () => {
    btn.disabled = true;
    msg.textContent = "";
    try {
      const sdk = await loadSdk();
      if (!sdk) throw new Error("會員系統連不上，晚點再試");
      if (!sdk.user) return goLogin(sdk);
      await claim(sdk);
    } catch (err) {
      msg.textContent = err.message;
      open();
    } finally {
      btn.disabled = false;
    }
  };

  // 文章裡的按鈕：已登入直接寄；沒登入先打開彈窗給他看
  openers.forEach((b) =>
    b.addEventListener("click", async () => {
      const sdk = await loadSdk();
      if (sdk && sdk.user) {
        open();
        run();
        return;
      }
      btn.textContent = "登入就能下載";
      open();
    })
  );
  btn.addEventListener("click", run);

  loadSdk().then((sdk) => {
    if (!sdk) return;
    btn.textContent = sdk.user ? "我要下載" : "登入就能下載";
    sdk.onAuthChange((user) => {
      btn.textContent = user ? "我要下載" : "登入就能下載";
      if (user && wantClaim) {
        wantClaim = false;
        claim(sdk).catch((err) => {
          msg.textContent = err.message;
          open();
        });
      }
    });
  });
})();
