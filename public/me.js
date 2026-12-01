// 揪咖中心：LetMeUse 登入 + 會員資料 + Quickky 卡連結
const $ = (id) => document.getElementById(id);

const setState = (name) => {
  ["loading", "guest", "member"].forEach((s) => {
    $("state-" + s).hidden = s !== name;
  });
};

const setMsg = (text, ok) => {
  const node = $("me-msg");
  node.textContent = text;
  node.className = "me-msg " + (ok ? "ok" : "err");
};

const renderQuickky = (url) => {
  const has = !!url;
  $("quickky-none").hidden = has;
  $("quickky-has").hidden = !has;
  if (has) $("quickky-view").href = url;
  renderQuickkyPreview(url);
};

// 左欄名片預覽：從 Quickky 公開 API 撈頭貼/名字/自介
const renderQuickkyPreview = async (url) => {
  const box = $("qk-preview");
  if (!url) {
    box.hidden = true;
    return;
  }
  $("qkp-view").href = url;
  box.hidden = false;
  try {
    const u = new URL(url);
    const slug = u.pathname.split("/").filter(Boolean)[0];
    if (slug && slug !== "c") {
      const res = await fetch(u.origin + "/api/public/profiles/" + encodeURIComponent(slug));
      if (res.ok) {
        const d = (await res.json()).data || {};
        if (d.avatarUrl) $("qkp-avatar").src = d.avatarUrl;
        $("qkp-name").textContent = d.displayName || slug;
        $("qkp-bio").textContent = d.bio || "還沒寫自介，點「編輯名片」補上";
        return;
      }
    }
    $("qkp-name").textContent = "我的名片";
    $("qkp-bio").textContent = "點「編輯名片」補頭貼和自介";
  } catch (err) {
    $("qkp-name").textContent = "我的名片";
    $("qkp-bio").textContent = "";
  }
};

const fillForm = (member) => {
  $("member-hello").textContent = `嗨，${member.nickname || member.name || "揪咖"}！你的名片、報名、信箱都在這裡`;
  $("m-nickname").value = member.nickname || "";
  $("m-contact").value = member.contact || "";
  $("m-ig").value = member.igHandle || "";
  $("m-bio").value = member.bio || "";
  $("m-quickky").value = member.quickkyUrl || "";
  // 從未表態（undefined）時預設打勾，明確關過就尊重
  $("m-wall").checked = member.showOnWall === true || member.showOnWall == null;
  availData = member.availability || {};
  renderAvail();
  renderQuickky(member.quickkyUrl);
  fillCard(member);
};

// 揪咖名片：網址、職業、地區、公開與否
const fillCard = (member) => {
  $("m-slug").value = member.slug || "";
  $("m-job").value = member.job || "";
  $("m-city").value = member.city || "";
  $("m-card-public").checked = member.cardPublic !== false;
  $("m-card-ig").checked = member.cardShowIg !== false;
  const view = $("m-card-view");
  view.hidden = !(member.slug && member.cardPublic !== false);
  view.href = "/@" + encodeURIComponent(member.slug || "");
  if (window.kakaCardEditor) window.kakaCardEditor.fill(member);
  if (window.loadMyKakas) window.loadMyKakas();
  // 左欄小名片預覽
  const lmuAvatar = (window.letmeuse && window.letmeuse.user && window.letmeuse.user.avatar) || "";
  const avatar = member.quickkyAvatar || member.avatar || lmuAvatar;
  if (avatar) $("mc-avatar").src = avatar;
  $("mc-name").textContent = member.nickname || member.name || "揪咖";
  $("mc-where").textContent = [member.job, member.city].filter(Boolean).join("・");
  $("mc-url").textContent = member.slug ? "wemeet.pipee.tw/@" + member.slug : "";
};

/* ---------- 我的空檔月曆 ---------- */

let availData = {}; // { "YYYY-MM-DD": "day"|"night"|"both" }
const AV_WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const avNow = new Date();
let avYear = avNow.getFullYear();
let avMonth = avNow.getMonth();

const renderAvail = () => {
  const grid = $("av-grid");
  const title = $("av-title");
  if (!grid) return;
  title.textContent = `${avYear} 年 ${avMonth + 1} 月`;
  grid.textContent = "";
  AV_WEEKDAYS.forEach((w) => {
    const d = document.createElement("span");
    d.className = "av-dow";
    d.textContent = w;
    grid.appendChild(d);
  });
  const first = new Date(avYear, avMonth, 1);
  const days = new Date(avYear, avMonth + 1, 0).getDate();
  const todayIso = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < first.getDay(); i++) grid.appendChild(document.createElement("span"));
  for (let d = 1; d <= days; d++) {
    const iso = `${avYear}-${String(avMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const cell = document.createElement("span");
    cell.className = "av-day";
    cell.textContent = d;
    if (iso < todayIso) {
      cell.classList.add("past");
    } else {
      const state = availData[iso];
      if (state) cell.classList.add("s-" + state);
      cell.addEventListener("click", () => {
        const order = [undefined, "day", "night", "both"];
        const next = order[(order.indexOf(availData[iso]) + 1) % order.length];
        if (next) availData[iso] = next;
        else delete availData[iso];
        renderAvail();
      });
    }
    grid.appendChild(cell);
  }
};

$("av-prev").addEventListener("click", () => {
  avMonth -= 1;
  if (avMonth < 0) { avMonth = 11; avYear -= 1; }
  renderAvail();
});
$("av-next").addEventListener("click", () => {
  avMonth += 1;
  if (avMonth > 11) { avMonth = 0; avYear += 1; }
  renderAvail();
});

const renderMySignups = (signups) => {
  const box = $("my-signups");
  const list = $("signup-list");
  list.textContent = "";
  const rows = signups.filter((s) => s.event);
  if (!rows.length) {
    box.hidden = true;
    return;
  }
  const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
  rows.forEach((s) => {
    const ev = s.event;
    const d = new Date(ev.date + "T00:00:00");
    const dateText = Number.isNaN(d.getTime()) ? ev.date : `${d.getMonth() + 1}/${d.getDate()}（週${WEEKDAYS[d.getDay()]}）`;
    const row = document.createElement("div");
    row.className = "signup-row" + (ev.past ? " past" : "");

    const t = document.createElement("p");
    t.className = "t";
    t.textContent = `${dateText} ${ev.title}　${ev.time || ""}`;
    row.appendChild(t);

    if (ev.location) {
      const loc = document.createElement("p");
      loc.className = "loc";
      loc.textContent = ev.location;
      row.appendChild(loc);
    }

    const foot = document.createElement("div");
    foot.className = "row-foot";
    const state = document.createElement("span");
    state.className = "state" + (s.paid ? " ok" : "");
    state.textContent = ev.past ? "圓滿結束" : s.paid ? "已確認 ✓" : "已報名・費用現場繳";
    foot.appendChild(state);
    if (ev.mapUrl && !ev.past) {
      const nav = document.createElement("a");
      nav.href = ev.mapUrl;
      nav.target = "_blank";
      nav.rel = "noopener";
      nav.textContent = "開啟導航 →";
      foot.appendChild(nav);
    }
    row.appendChild(foot);
    list.appendChild(row);
  });
  box.hidden = false;
};

const loadMember = async () => {
  const res = await fetch("/api/me", { headers: lmuAuthHeaders() });
  if (!res.ok) throw new Error("載入會員資料失敗");
  const { member } = await res.json();
  fillForm(member);
  setState("member");
  if (window.loadInbox) window.loadInbox();
  try {
    const sr = await fetch("/api/me/signups", { headers: lmuAuthHeaders() });
    if (sr.ok) renderMySignups((await sr.json()).signups || []);
  } catch (err) {}
};

const saveMember = async () => {
  $("btn-save").disabled = true;
  setMsg("", true);
  try {
    const res = await fetch("/api/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...lmuAuthHeaders() },
      body: JSON.stringify({
        nickname: $("m-nickname").value.trim(),
        contact: $("m-contact").value.trim(),
        igHandle: $("m-ig").value.trim(),
        bio: $("m-bio").value.trim(),
        quickkyUrl: $("m-quickky").value.trim(),
        showOnWall: $("m-wall").checked,
        availability: availData,
        slug: $("m-slug").value.trim(),
        job: $("m-job").value.trim(),
        city: $("m-city").value.trim(),
        cardPublic: $("m-card-public").checked,
        cardShowIg: $("m-card-ig").checked,
        avatar: (window.letmeuse && window.letmeuse.user && window.letmeuse.user.avatar) || "",
        ...(window.kakaCardEditor ? window.kakaCardEditor.collect() : {}),
      }),
    });
    const data = await res.json();
    if (res.ok && data.member) {
      setMsg("已儲存 ✓", true);
      renderQuickky(data.member.quickkyUrl);
      fillCard(data.member);
    } else {
      setMsg(data.error || "儲存失敗，再試一次", false);
    }
  } catch (err) {
    setMsg("連線失敗，再試一次", false);
  } finally {
    $("btn-save").disabled = false;
  }
};

const init = async () => {
  const sdk = await waitForLetMeUse();
  if (!sdk) {
    setState("guest");
    return;
  }
  const sync = async (user) => {
    if (!user) {
      setState("guest");
      return;
    }
    setState("loading");
    try {
      await loadMember();
    } catch (err) {
      setState("guest");
    }
  };
  sdk.onAuthChange(sync);
  sync(sdk.user);

  $("btn-login").addEventListener("click", () => sdk.login());
  $("btn-logout").addEventListener("click", () => sdk.logout());

  /* ---- 站內 30 秒建卡：SSO 換 Quickky token → 上傳頭貼 → 建卡 → 回寫檔案 ---- */
  const QK_API = "https://quickky.isnowfriend.com";
  const qkMsg = (text, ok) => {
    const node = $("qk-msg");
    node.textContent = text;
    node.className = "me-msg " + (ok ? "ok" : "err");
  };
  const qkGetToken = async () => {
    const ex = await fetch("https://letmeuse.isnowfriend.com/api/auth/sso/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + sdk.getToken() },
      body: JSON.stringify({ targetAppId: "app_DddZG5K0" }),
    });
    const exJson = await ex.json();
    const code = (exJson.data || exJson).code;
    if (!ex.ok || !code) throw new Error("SSO exchange failed");
    const rd = await fetch("https://letmeuse.isnowfriend.com/api/auth/sso/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, appId: "app_DddZG5K0" }),
    });
    const rdJson = await rd.json();
    const token = ((rdJson.data || rdJson).accessToken) || "";
    if (!rd.ok || !token) throw new Error("SSO redeem failed");
    return token;
  };

  if ($("qk-build")) {
    $("qk-build").addEventListener("click", async () => {
      if (!sdk.user) return;
      const btn = $("qk-build");
      btn.disabled = true;
      try {
        qkMsg("連接 Quickky 帳號中⋯", true);
        const token = await qkGetToken();
        const auth = { Authorization: "Bearer " + token };

        // 頭貼（選填）
        let avatarUrl = "";
        const file = $("qk-avatar").files[0];
        if (file) {
          qkMsg("上傳頭貼中⋯", true);
          const fd = new FormData();
          fd.append("file", file);
          const up = await fetch(QK_API + "/api/upload", { method: "POST", headers: auth, body: fd });
          const upJson = await up.json();
          if (up.ok && upJson.data && upJson.data.url) avatarUrl = upJson.data.url;
        }

        const nickname = $("m-nickname").value.trim() || (sdk.user.name || "Chill 友");
        const line = $("qk-line").value.trim() || "揪可樂小聚認識的朋友，來掃我的卡！";

        qkMsg("建立卡片中⋯", true);
        if (avatarUrl || nickname) {
          await fetch(QK_API + "/api/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json", ...auth },
            body: JSON.stringify({ displayName: nickname, ...(avatarUrl ? { avatarUrl } : {}) }),
          }).catch(() => {});
        }
        const cardRes = await fetch(QK_API + "/api/cards", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...auth },
          body: JSON.stringify({
            title: nickname.slice(0, 14),
            subtitle: line.slice(0, 60),
            blocks: [{ type: "text", content: line }],
            visibility: "public",
          }),
        });
        const cardJson = await cardRes.json();
        const card = cardJson.data || {};
        if (!cardRes.ok || !card.id) throw new Error((cardJson && cardJson.error) || "建卡失敗");

        // 卡片網址：有 slug 用 /{slug}/{id}，否則 /c/{id}
        let slug = "";
        try {
          const pf = await (await fetch(QK_API + "/api/profile", { headers: auth })).json();
          slug = (pf.data || {}).slug || "";
        } catch (err) {}
        const cardUrl = QK_API + "/" + (slug ? encodeURIComponent(slug) + "/" : "c/") + card.id;

        // 回寫會員檔案（連結 + 上牆），存檔會自動同步 Quickky 頭貼
        $("m-quickky").value = cardUrl;
        $("m-wall").checked = $("qk-wall2").checked;
        await saveMember();
        qkMsg("卡片建好了 ✓ 頭貼已同步、已掛進你的檔案", true);
      } catch (err) {
        console.error("quick card failed:", err);
        qkMsg("沒建成：" + (err.message || "再試一次") + "，或走下面的進階編輯", false);
      } finally {
        btn.disabled = false;
      }
    });
  }

  // 去 Quickky 建卡：已登入就走 SSO（免重新登入），失敗退回普通連結
  const QUICKKY_APP_ID = "app_DddZG5K0";
  $("quickky-create").addEventListener("click", async (e) => {
    if (!sdk.user) return; // 未登入照普通連結走
    e.preventDefault();
    const fallback = $("quickky-create").href;
    try {
      const res = await fetch("https://letmeuse.isnowfriend.com/api/auth/sso/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + sdk.getToken() },
        body: JSON.stringify({ targetAppId: QUICKKY_APP_ID }),
      });
      const json = await res.json();
      const code = (json.data || json).code;
      if (res.ok && code) {
        window.open(
          "https://quickky.isnowfriend.com/sso#code=" + encodeURIComponent(code) + "&next=" + encodeURIComponent("/dashboard"),
          "_blank",
          "noopener"
        );
        return;
      }
    } catch (err) {}
    window.open(fallback, "_blank", "noopener");
  });

  /* ---- 站內編輯名片：SSO 拿 Quickky token → 讀/寫 profile ---- */
  const qkeMsg = (text, ok) => {
    const node = $("qke-msg");
    node.textContent = text;
    node.className = "me-msg " + (ok ? "ok" : "err");
  };
  let qkToken = "";
  $("qkp-edit").addEventListener("click", async () => {
    const boxE = $("qk-editbox");
    if (!boxE.hidden) {
      boxE.hidden = true;
      return;
    }
    try {
      qkeMsg("連接 Quickky⋯", true);
      qkToken = qkToken || (await qkGetToken());
      const pf = (await (await fetch(QK_API + "/api/profile", { headers: { Authorization: "Bearer " + qkToken } })).json()).data || {};
      $("qke-name").value = pf.displayName || "";
      $("qke-bio").value = pf.bio || "";
      boxE.hidden = false;
      qkeMsg("", true);
    } catch (err) {
      qkeMsg("連不上 Quickky，再試一次", false);
    }
  });
  $("qke-save").addEventListener("click", async () => {
    const btn = $("qke-save");
    btn.disabled = true;
    try {
      qkToken = qkToken || (await qkGetToken());
      const auth = { Authorization: "Bearer " + qkToken };
      let avatarUrl;
      const file = $("qke-avatar").files[0];
      if (file) {
        qkeMsg("上傳頭貼中⋯", true);
        const fd = new FormData();
        fd.append("file", file);
        const up = await (await fetch(QK_API + "/api/upload", { method: "POST", headers: auth, body: fd })).json();
        if (up.data && up.data.url) avatarUrl = up.data.url;
      }
      qkeMsg("儲存中⋯", true);
      const res = await fetch(QK_API + "/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify({
          displayName: $("qke-name").value.trim(),
          bio: $("qke-bio").value.trim(),
          ...(avatarUrl ? { avatarUrl } : {}),
        }),
      });
      if (!res.ok) throw new Error("save failed");
      qkeMsg("名片更新了 ✓", true);
      $("qk-editbox").hidden = true;
      renderQuickkyPreview($("m-quickky").value.trim());
      saveMember(); // 順手同步 wemeet 側的頭貼快取
    } catch (err) {
      qkeMsg("沒存成，再試一次", false);
    } finally {
      btn.disabled = false;
    }
  });
};

$("btn-save").addEventListener("click", saveMember);
init();
