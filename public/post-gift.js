// 文章的筆記：
// - 文章裡 [[筆記]] 的地方畫一張筆記卡（標題、目錄、馬賽克、我要下載）
// - 卡片按鈕或 [文字](#筆記) 連結 → 彈窗：標題＋馬賽克，「我要領取」「不用了」
// - 我要領取 → 沒登入先登入（沒會員可註冊）→ 寄到會員中心的信箱 → 換成「已寄出」畫面
(() => {
  const post = window.__POST__;
  const cards = Array.from(document.querySelectorAll("[data-gift-card]"));
  const dialog = document.getElementById("gift-dialog");
  if (!post || !post.giftTitle || !dialog) {
    cards.forEach((c) => c.remove());
    document.querySelectorAll("[data-gift-open]").forEach((a) => a.replaceWith(document.createTextNode(a.textContent)));
    return;
  }
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  /* ---------- 文章裡的筆記卡 ---------- */
  cards.forEach((card) => {
    card.appendChild(mk("p", "po-gift-kicker", "會員限定・不公開"));
    card.appendChild(mk("p", "po-gift-title", post.giftTitle));
    const ol = mk("ol", "po-gift-outline");
    (post.giftOutline || []).forEach((h) => ol.appendChild(mk("li", null, h)));
    if (ol.children.length) card.appendChild(ol);
    const lock = mk("div", "po-gift-lock");
    lock.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 5; i += 1) lock.appendChild(mk("i"));
    card.appendChild(lock);
    const btn = mk("button", "btn btn-primary", "我要下載");
    btn.type = "button";
    btn.setAttribute("data-gift-open", "");
    card.appendChild(btn);
    card.hidden = false;
  });

  /* ---------- 彈窗 ---------- */
  const ask = document.getElementById("gd-ask");
  const done = document.getElementById("gd-done");
  const yes = document.getElementById("gd-yes");
  const msg = document.getElementById("gd-msg");
  document.getElementById("gd-title").textContent = post.giftTitle;
  document.getElementById("gd-done-text").textContent = `「${post.giftTitle}」放在會員中心的信箱，到那裡下載。`;

  const show = (view) => {
    ask.hidden = view !== "ask";
    done.hidden = view !== "done";
    msg.textContent = "";
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
  };
  dialog.querySelectorAll("[data-gift-close]").forEach((b) => b.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  document.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-gift-open]");
    if (!opener) return;
    e.preventDefault();
    show("ask");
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
    show("done");
  };

  const fail = (err) => {
    show("ask");
    msg.textContent = err.message;
  };

  yes.addEventListener("click", async () => {
    yes.disabled = true;
    try {
      const sdk = await loadSdk();
      if (!sdk) throw new Error("會員系統連不上，晚點再試");
      if (!sdk.user) return goLogin(sdk);
      await claim(sdk);
    } catch (err) {
      fail(err);
    } finally {
      yes.disabled = false;
    }
  });

  // 先載好登入，按「我要領取」時不用等；為了領取去登入的人，登入完直接寄
  loadSdk().then((sdk) => {
    if (!sdk) return;
    sdk.onAuthChange((user) => {
      if (user && wantClaim) {
        wantClaim = false;
        claim(sdk).catch(fail);
      }
    });
  });
})();
