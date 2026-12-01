// 報名問卷：動態步驟流程
// 完整流程 [0選場次, 1稱呼, 2須知, 3IG, 4想說的話]
// 帶場次進來 → 跳過 0；會員資料齊全 → 跳過 1/3/4（會員秒報名：勾須知就送出）
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const ALL_STEPS = [0, 1, 2, 3, 4, 5, 6];

const $ = (id) => document.getElementById(id);
const steps = [...document.querySelectorAll(".step")];

let flow = [...ALL_STEPS];
let flowPos = 0;
let skipEventStep = false; // 帶 ?event= 進來且有效
let memberExpress = false; // 會員資料齊全
let memberNickname = "";

const fmtDate = (iso) => {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getMonth() + 1}/${d.getDate()}（週${WEEKDAYS[d.getDay()]}）`;
};

const setMsg = (text) => {
  const node = $("quiz-msg");
  node.textContent = text;
  node.className = "quiz-msg" + (text ? " err" : "");
};

const eventHasExtras = (ev) => !!(ev && (ev.poll || ev.preTask || ev.ask || ev.photoAsk || (Array.isArray(ev.asks) && ev.asks.length)));

const computeFlow = () => {
  let f = [...ALL_STEPS];
  const ev = typeof currentEvent === "function" ? currentEvent() : null;
  if (skipEventStep) f = f.filter((s) => s !== 0);
  if (!eventHasExtras(ev)) f = f.filter((s) => s !== 3); // 沒場次專屬問題就跳過
  if (memberExpress) f = f.filter((s) => s !== 1 && s !== 2 && s !== 5 && s !== 6);
  flow = f;
  if (flowPos >= flow.length) flowPos = flow.length - 1;
};

const renderProgress = (done) => {
  const dots = [...$("progress").children];
  dots.forEach((d, i) => {
    const idx = flow.indexOf(i);
    d.style.display = idx === -1 ? "none" : "";
    d.classList.toggle("on", done || (idx !== -1 && idx <= flowPos));
  });
};

let eventsCache = [];

const currentEvent = () =>
  eventsCache.find((e) => e.id === ((document.querySelector('input[name="eventId"]:checked') || {}).value || ""));

/* 時段投票（event.poll）：可複選，答案跟報名一起送出 */
const renderPoll = () => {
  const ev = currentEvent();
  const box = $("poll-box");
  if (!box) return;
  if (!ev || !ev.poll) { box.hidden = true; return; }
  box.hidden = false;
  $("poll-q").innerHTML = (ev.poll.question || "哪些時段你可以？") + '<span class="req-star" aria-hidden="true">*</span>（可複選）';
  const wrap = $("poll-chips");
  const kept = new Set([...wrap.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value));
  const prevOther = (wrap.querySelector("#poll-other-text") || {}).value || "";
  wrap.textContent = "";
  (ev.poll.options || []).forEach((opt) => {
    const label = document.createElement("label");
    label.className = "gchip";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.name = "poll-pick";
    cb.value = opt;
    cb.checked = kept.has(opt);
    label.appendChild(cb);
    label.appendChild(document.createTextNode(opt));
    wrap.appendChild(label);
  });
  if (ev.poll.allowOther) {
    const label = document.createElement("label");
    label.className = "gchip";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.name = "poll-pick";
    cb.value = "__other__";
    cb.checked = kept.has("__other__");
    const txt = document.createElement("input");
    txt.type = "text";
    txt.id = "poll-other-text";
    txt.maxLength = 30;
    txt.placeholder = "自己填";
    txt.value = prevOther;
    txt.hidden = !cb.checked;
    cb.addEventListener("change", () => {
      txt.hidden = !cb.checked;
      if (cb.checked) txt.focus();
    });
    txt.addEventListener("click", (e) => e.preventDefault());
    label.appendChild(cb);
    label.appendChild(document.createTextNode("其他"));
    label.appendChild(txt);
    wrap.appendChild(label);
  }
};

/* 場次自訂問答 + 照片（event.ask / event.photoAsk） */
let uploadedPhotoId = "";
let photoUploading = false;

/* 許願牆：這場大家許願想讀的書，塞在許願題上方（快取避免重複抓） */
const wishCache = {};
const renderWishWall = async (ev, asksBox) => {
  if (!ev || typeof ev.wishAsk !== "number") return;
  const anchor = asksBox.children[ev.wishAsk];
  if (!anchor) return;
  const wall = document.createElement("div");
  wall.className = "wish-wall";
  wall.innerHTML = '<p class="wish-wall-title">大家許願想讀的書</p>';
  asksBox.insertBefore(wall, anchor);
  let wishes = wishCache[ev.id];
  if (!wishes) {
    try {
      const res = await fetch("/api/events/" + encodeURIComponent(ev.id) + "/wishes");
      wishes = res.ok ? (await res.json()).wishes || [] : [];
      wishCache[ev.id] = wishes;
    } catch (err) {
      wishes = [];
    }
  }
  if (!wishes.length) {
    wall.appendChild(Object.assign(document.createElement("p"), { className: "wish-item wish-empty", textContent: "還沒有人許願，第一個寫下來的就是你" }));
    return;
  }
  wishes.forEach(({ wish, name }) => {
    const row = document.createElement("p");
    row.className = "wish-item";
    row.textContent = `《${wish}》`;
    if (name) {
      const who = document.createElement("span");
      who.className = "wish-who";
      who.textContent = `　${name} 許願`;
      row.appendChild(who);
    }
    wall.appendChild(row);
  });
};

const renderExtras = () => {
  const ev = currentEvent();
  const askBox = $("ask-box");
  const photoBox = $("photo-box");
  const asksBox = $("asks-box");
  if (asksBox) {
    if (ev && Array.isArray(ev.asks) && ev.asks.length) {
      const kept = [...asksBox.querySelectorAll("input")].map((i) => i.value);
      asksBox.hidden = false;
      asksBox.innerHTML = "";
      ev.asks.forEach((q, i) => {
        const label = document.createElement("label");
        label.className = "field";
        const span = document.createElement("span");
        span.innerHTML = (q.label || "問題") + (q.required ? '<span class="req-star" aria-hidden="true">*</span>' : "");
        const inp = document.createElement("input");
        inp.type = "text";
        inp.maxLength = 200;
        inp.className = "f-ask-input";
        inp.placeholder = q.placeholder || "";
        if (kept[i]) inp.value = kept[i];
        label.appendChild(span);
        label.appendChild(inp);
        asksBox.appendChild(label);
      });
      renderWishWall(ev, asksBox);
    } else {
      asksBox.hidden = true;
      asksBox.innerHTML = "";
    }
  }
  if (askBox) {
    if (ev && ev.ask) {
      askBox.hidden = false;
      $("ask-label").innerHTML = (ev.ask.label || "問題") + (ev.ask.required ? '<span class="req-star" aria-hidden="true">*</span>' : "");
      $("f-answer").placeholder = ev.ask.placeholder || "";
    } else {
      askBox.hidden = true;
    }
  }
  if (photoBox) {
    if (ev && ev.photoAsk) {
      photoBox.hidden = false;
      $("photo-label").innerHTML = (ev.photoAsk.label || "上傳照片") + (ev.photoAsk.required ? '<span class="req-star" aria-hidden="true">*</span>' : "");
      $("photo-msg").textContent = ev.photoAsk.hint || "";
    } else {
      photoBox.hidden = true;
    }
  }
};

const uploadPhoto = async (file) => {
  photoUploading = true;
  uploadedPhotoId = "";
  $("photo-msg").textContent = "照片處理中⋯";
  try {
    // 前端縮圖：最長邊 1280、JPEG 0.82，手機大圖也秒傳
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.82);
    $("photo-msg").textContent = "上傳中⋯";
    const res = await fetch("/api/signup-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    });
    const d = await res.json();
    if (res.ok && d.id) {
      uploadedPhotoId = d.id;
      $("photo-msg").textContent = "照片上傳好了 ✓";
    } else {
      $("photo-msg").textContent = d.error || "上傳失敗，再選一次";
    }
  } catch (err) {
    $("photo-msg").textContent = "照片處理失敗，換一張試試";
  } finally {
    photoUploading = false;
  }
};

document.addEventListener("change", (e) => {
  if (e.target && e.target.id === "f-photo" && e.target.files && e.target.files[0]) {
    uploadPhoto(e.target.files[0]);
  }
});

/* 報名前置任務（event.preTask）：連結＋必勾確認 */
const renderTask = () => {
  const ev = currentEvent();
  const box = $("task-box");
  if (!box) return;
  if (!ev || !ev.preTask) { box.hidden = true; return; }
  box.hidden = false;
  $("task-text").textContent = ev.preTask.text || "先完成小任務再報名";
  $("task-link").href = ev.preTask.url || "#";
  $("task-confirm").textContent = ev.preTask.confirmLabel || "我完成了";
};

document.addEventListener("change", (e) => {
  if (e.target && e.target.name === "eventId") { computeFlow(); renderPoll(); renderTask(); renderExtras(); }
});

const updateFeeBox = () => {
  const picked = (document.querySelector('input[name="eventId"]:checked') || {}).value || "";
  const ev = eventsCache.find((e) => e.id === picked);
  const fee = ev && ev.fee != null ? ev.fee : 50;
  document.getElementById("fee-num").textContent = fee === 0 ? "免報名費" : `報名費 $${fee}`;
  document.getElementById("fee-sub").textContent =
    (ev && ev.feeNote) || (ev && ev.prepay ? "先匯款鎖定名額（報名完成會給帳號），不方便匯款現場繳也 OK" : "現場繳費就好，不用先匯款");
  const agreeTxt = document.getElementById("agree-pay-text");
  if (agreeTxt)
    agreeTxt.textContent =
      ev && ev.fee === 0
        ? "我了解餐點／消費自己點自己付"
        : ev && ev.prepay
        ? "我了解報名費金額與付款方式（先匯款鎖位，或現場繳）"
        : "我了解活動報名費金額，當天現場繳費";
};

const applyFlow = () => {
  const step = flow[flowPos];
  if (step === 3) { renderPoll(); renderTask(); renderExtras(); }
  if (step === 4) updateFeeBox();
  steps.forEach((s) => s.classList.toggle("on", s.dataset.step === String(step)));
  renderProgress(false);
  $("quiz-nav").hidden = false;
  $("btn-prev").hidden = flowPos === 0;
  $("btn-next").textContent = flowPos === flow.length - 1 ? "送出報名" : "下一步 →";
  setMsg("");
};

const showDone = () => {
  steps.forEach((s) => s.classList.toggle("on", s.dataset.step === "done"));
  renderProgress(true);
  $("quiz-nav").hidden = true;
  // 會員用暱稱打招呼，秒報名的爽感收尾
  if (memberNickname) {
    const title = document.getElementById("done-title");
    if (title && title.textContent === "報名成功！") title.textContent = `${memberNickname}，報名成功！`;
  }
  setMsg("");
};

/* ---------- 場次選項 ---------- */

const loadEvents = async () => {
  try {
    const res = await fetch("/api/events");
    const { events = [] } = await res.json();
    eventsCache = events;
    const box = $("event-choices");
    const waitlistOption = box.firstElementChild; // 「先加入名單」固定墊底
    const preselect = new URLSearchParams(location.search).get("event") || "";
    let preselected = null;

    // API 已按日期升冪，逐一插在名單選項前 → 日期近的在最上面
    events.forEach((ev) => {
      if (ev.past) return;
      const left = ev.left != null ? ev.left : (!ev.hideCount && ev.capacity ? Math.max(0, ev.capacity - (ev.signedUp || 0)) : null);
      const isFull = ev.status === "closed" || (left !== null && left <= 0);
      if (isFull) return;

      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "eventId";
      input.value = ev.id;
      if (ev.id === preselect) {
        input.checked = true;
        preselected = ev;
      }

      const text = document.createElement("span");
      const title = document.createElement("span");
      title.className = "t";
      title.textContent = `${fmtDate(ev.date)} ${ev.title}`;
      const sub = document.createElement("span");
      sub.className = "s";
      const slotTxt = isFull
        ? "　" + (ev.fullText || "已滿團")
        : ev.buyoutMode
        ? (ev.buyoutMode.reached ? "　包場達成！剩最後幾位" : `　已揪 ${ev.buyoutMode.signed} 人・再 ${ev.buyoutMode.goal - ev.buyoutMode.signed} 人包場`)
        : left !== null ? `　剩 ${left} 名額` : "";
      sub.textContent = `${ev.time || ""}｜${ev.location || "地點確認中"}` + slotTxt + (ev.note ? `
${ev.note}` : "");
      sub.style.whiteSpace = "pre-line";
      text.appendChild(title);
      text.appendChild(document.createElement("br"));
      text.appendChild(sub);

      label.appendChild(input);
      label.appendChild(text);
      box.insertBefore(label, waitlistOption);
    });

    if (preselected) {
      // 滿版場次看板（破格主視覺）；標題手寫底線用 squiggle
      const t = document.getElementById("eh-title");
      t.textContent = "";
      const sq = document.createElement("span");
      sq.className = "squiggle";
      sq.textContent = preselected.title;
      t.appendChild(sq);
      const meta = document.getElementById("eh-meta");
      meta.textContent = `${fmtDate(preselected.date)}・${preselected.time || ""}`;
      if (preselected.location) {
        meta.appendChild(document.createElement("br"));
        meta.appendChild(document.createTextNode(preselected.location));
      }
      const poster = $("eh-poster");
      if (preselected.poster) {
        poster.src = preselected.poster;
        poster.hidden = false;
        $("event-hero").classList.add("has-poster");
      } else {
        poster.hidden = true;
        $("event-hero").classList.remove("has-poster");
      }
      // 活動簡介＋費用說明（分享連結進來的人才看得到賣點）
      const noteEl = $("eh-note");
      if (noteEl) {
        const parts = [preselected.note || "", preselected.feeNote || ""].filter(Boolean);
        noteEl.hidden = !parts.length;
        noteEl.textContent = parts.join("　");
      }
      // 活動流程表
      const ag = $("eh-agenda");
      if (ag) {
        if (Array.isArray(preselected.agenda) && preselected.agenda.length) {
          ag.hidden = false;
          ag.textContent = "";
          preselected.agenda.forEach((row) => {
            const li = document.createElement("li");
            const b = document.createElement("b");
            b.textContent = row.t || "";
            li.appendChild(b);
            li.appendChild(document.createTextNode(" " + (row.x || "")));
            ag.appendChild(li);
          });
        } else {
          ag.hidden = true;
        }
      }
      $("event-hero").hidden = false;
      document.body.classList.add("has-event-hero");
      skipEventStep = true;
      computeFlow();
      applyFlow();
    }
  } catch (err) {
    setMsg("活動載入失敗，可以先選「加入名單」完成報名");
  }
};

const exitPickedMode = () => {
  $("picked-banner").hidden = true;
  $("event-hero").hidden = true;
  document.body.classList.remove("has-event-hero");
  skipEventStep = false;
  flowPos = 0;
  computeFlow();
  applyFlow();
};
$("picked-change").addEventListener("click", exitPickedMode);
$("eh-change").addEventListener("click", exitPickedMode);

/* ---------- 完成頁一鍵入會：登入/註冊 → 資料自動寫進會員檔案（含認親） ---------- */

let submittedProfile = null;

const wireJoin = () => {
  const btn = document.getElementById("btn-join");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    const sdk = await waitForLetMeUse();
    if (!sdk) {
      $("join-msg").textContent = "登入元件載入中，再按一次試試";
      return;
    }
    sdk.login();
    // 等註冊/登入完成，把剛填的資料存進會員檔案
    const timer = setInterval(async () => {
      if (!sdk.user) return;
      clearInterval(timer);
      btn.disabled = true;
      $("join-msg").textContent = "建立中⋯";
      try {
        await fetch("/api/me", { headers: lmuAuthHeaders() }); // 先建檔
        await fetch("/api/me", {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...lmuAuthHeaders() },
          body: JSON.stringify(submittedProfile || {}),
        });
        $("join-msg").innerHTML = '會員建好了 ✓ 這次報名已掛進你的帳號，<a href="/me">去揪咖中心看看 →</a>';
        btn.hidden = true;
        if (window.__wemeetBellRefresh) setTimeout(window.__wemeetBellRefresh, 600);
      } catch (err) {
        $("join-msg").textContent = "資料同步沒成功，去揪咖中心補一下就好";
      }
    }, 800);
  });
};
wireJoin();

/* ---------- 會員秒報名 ---------- */

// 非會員：步驟一給「登入帶入」入口；登入成功立刻重跑帶入
const wireMemberCue = async () => {
  const sdk = await waitForLetMeUse();
  if (!sdk) return;
  const cue = $("member-cue");
  if (!sdk.user) cue.hidden = false;
  const embedded = document.documentElement.classList.contains("embed") && window.parent !== window;
  $("cue-login").addEventListener("click", () => {
    // 嵌在活動頁 modal 裡：登入視窗請外層開（iframe 內開會被框住），登入後外層會重載表單
    if (embedded) window.parent.postMessage({ type: "wemeet-login" }, location.origin);
    else sdk.login();
  });
  sdk.onAuthChange((user) => {
    cue.hidden = !!user;
    if (user) {
      prefillFromMember();
      resumePendingSignup();
    }
  });
  // 嵌在活動頁裡：外層登入完會重載這個表單，回來就接著送出剛剛那筆
  if (sdk.user) resumePendingSignup();
};
wireMemberCue();

const prefillFromMember = async () => {
  const sdk = await waitForLetMeUse();
  if (!sdk || !sdk.user) return;
  try {
    const res = await fetch("/api/me", { headers: lmuAuthHeaders() });
    if (!res.ok) return;
    const { member } = await res.json();
    if (member.nickname && !$("f-name").value) $("f-name").value = member.nickname;
    if (member.contact && !$("f-contact").value) $("f-contact").value = member.contact;
    if (member.age && !$("f-age").value) $("f-age").value = member.age;
    if (member.igHandle && !$("f-ig").value) $("f-ig").value = member.igHandle;
    memberNickname = member.nickname || "";

    // 資料齊全 → 秒報名模式（還停在流程開頭才切，避免打斷已在填的人）
    if (member.nickname && member.contact && member.age && flowPos === 0) {
      memberExpress = true;
      $("express-banner").hidden = false;
      computeFlow();
      applyFlow();
    }
  } catch (err) {}
};

$("express-off").addEventListener("click", () => {
  $("express-banner").hidden = true;
  memberExpress = false;
  flowPos = 0;
  computeFlow();
  applyFlow();
});

/* ---------- 驗證與送出 ---------- */

const validate = (step) => {
  if (step === 6 && !document.querySelector('input[name="why-pick"]:checked')) {
    return "點一個想來的原因就好，我們真的會照這個調整活動";
  }
  if (step === 1) {
    if (!$("f-name").value.trim()) return "暱稱要填喔，不然不知道怎麼叫你";
    const evL = currentEvent();
    if (evL && evL.lineRequired && !$("f-contact").value.trim()) return "這場用 LINE 聯繫與確認，LINE ID 一定要填喔";
    if (!$("f-contact").value.trim() && !$("f-phone").value.trim()) return "LINE ID 或電話至少留一個，才通知得到你";
  }
  if (step === 2) {
    const age = parseInt($("f-age").value, 10);
    if (!age || age < 12 || age > 99) return "年紀填一下（12–99），方便我們簡單安排";
    const pickedEv = currentEvent();
    if (pickedEv && pickedEv.ratio && !(document.querySelector('input[name="gender"]:checked') || {}).value) {
      return "這場會平衡參加組成，性別選一下";
    }
    if (!$("f-job").value.trim()) return "職業寫一下（大概就好），方便我們簡單安排";
    if (!$("f-city").value.trim()) return "住哪一帶寫一下，之後選場地會參考";
  }
  if (step === 3) {
    const pickedEv = currentEvent();
    if (pickedEv && pickedEv.poll) {
      const picked = [...document.querySelectorAll('input[name="poll-pick"]:checked')];
      if (!picked.length) return "「" + (pickedEv.poll.question || "單選題") + "」勾一下就能繼續";
      if (picked.some((c) => c.value === "__other__") && !((($("poll-other-text") || {}).value || "").trim())) {
        return "勾了「其他」就順手寫一下是什麼";
      }
    }
    if (pickedEv && pickedEv.preTask && !$("f-task").checked) {
      return "完成小任務再勾「" + (pickedEv.preTask.confirmLabel || "我完成了") + "」就能繼續";
    }
    if (pickedEv && pickedEv.ask && pickedEv.ask.required && !$("f-answer").value.trim()) {
      return (pickedEv.ask.label || "問題") + "填一下就能繼續";
    }
    if (pickedEv && Array.isArray(pickedEv.asks)) {
      const vals = [...document.querySelectorAll(".f-ask-input")].map((i) => i.value.trim());
      for (let qi = 0; qi < pickedEv.asks.length; qi++) {
        if (pickedEv.asks[qi].required && !vals[qi]) return (pickedEv.asks[qi].label || "問題") + "填一下就能繼續";
        const need = pickedEv.asks[qi].minLen;
        if (need && vals[qi] && vals[qi].length < need) return (pickedEv.asks[qi].label || "問題") + "至少寫 " + need + " 個字，認真填喔";
      }
    }
    if (pickedEv && pickedEv.photoAsk && pickedEv.photoAsk.required) {
      if (photoUploading) return "照片還在上傳，等它一下";
      if (!uploadedPhotoId) return "上傳一張照片，拍一下就好";
    }
  }
  if (step === 4) {
    if (!$("f-agree-pay").checked || !$("f-agree-attend").checked) return "兩個都勾一下，我們才能幫你留位子";
    // 秒報名模式跳過稱呼步，送出前補驗會員資料真的有帶到
    if (memberExpress && (!$("f-name").value.trim() || (!$("f-contact").value.trim() && !$("f-phone").value.trim()) || !parseInt($("f-age").value, 10))) {
      return "會員資料沒帶齊，請改用完整流程填寫";
    }
  }
  return "";
};

// 2026-12-01 起報名一定要是揪咖：沒登入就先把填好的表單收起來 → 登入/註冊 → 自動送出
const PENDING_KEY = "wemeet-pending-signup";
const askLoginThenSubmit = async (payload) => {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(payload));
  } catch (err) {}
  setMsg("最後一步：成為揪咖（登入或註冊），報名就完成了");
  const embedded = document.documentElement.classList.contains("embed") && window.parent !== window;
  if (embedded) {
    window.parent.postMessage({ type: "wemeet-login" }, location.origin);
    return;
  }
  const sdk = await waitForLetMeUse();
  if (sdk) sdk.login();
  else setMsg("登入元件載入中，再按一次送出");
};
const resumePendingSignup = () => {
  let pending = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
    sessionStorage.removeItem(PENDING_KEY);
  } catch (err) {}
  if (pending && window.letmeuse && window.letmeuse.user) submit({ ...pending, avatar: window.letmeuse.user.avatar || "" });
};

const buildPayload = () => ({
  eventId: (document.querySelector('input[name="eventId"]:checked') || {}).value || "",
  name: $("f-name").value.trim(),
  contact: $("f-contact").value.trim() || $("f-phone").value.trim(),
  phone: $("f-phone").value.trim(),
  age: parseInt($("f-age").value, 10) || 0,
  note: $("f-note").value.trim(),
  job: $("f-job").value.trim(),
  city: $("f-city").value.trim(),
  whyPicks: [...document.querySelectorAll('input[name="why-pick"]:checked')].map((c) => c.value),
  igHandle: $("f-ig").value.trim(),
  igFollowed: $("f-followed").checked,
  gender: (document.querySelector('input[name="gender"]:checked') || {}).value || "",
  picks: [...document.querySelectorAll('input[name="poll-pick"]:checked')].map((c) =>
    c.value === "__other__" ? "其他：" + ((($("poll-other-text") || {}).value || "").trim()) : c.value
  ),
  preTaskDone: $("f-task") ? $("f-task").checked : false,
  answer: $("f-answer") ? $("f-answer").value.trim() : "",
  answers: [...document.querySelectorAll(".f-ask-input")].map((i) => i.value.trim()),
  photoId: uploadedPhotoId,
  agreedPayment: $("f-agree-pay").checked,
  agreedAttend: $("f-agree-attend").checked,
  avatar: (window.letmeuse && window.letmeuse.user && window.letmeuse.user.avatar) || "",
});

const submit = async (pendingPayload) => {
  const btn = $("btn-next");
  const payload = pendingPayload || buildPayload();
  if (!(window.letmeuse && window.letmeuse.user)) {
    askLoginThenSubmit(payload);
    return;
  }
  btn.disabled = true;
  setMsg("");
  try {
    const res = await fetch("/api/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...lmuAuthHeaders() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.status === 401 && data.needLogin) {
      askLoginThenSubmit(payload);
      return;
    }
    if (res.ok && data.success) {
      // 候補：軟文案（不透露額度機制）
      if (data.waitlisted) {
        document.getElementById("done-title").textContent = "報名收到了！";
        const sub = document.getElementById("done-sub");
        sub.innerHTML = "你的資料<strong>已經在名單上</strong>，不用重複報名。<br>";
        sub.appendChild(document.createTextNode(data.waitNote || "這場報名很熱烈，我們會依序私訊確認名額。"));
        document.getElementById("done-next-text").innerHTML = "場次確定會<strong>第一時間通知你</strong>；<br>想問進度，私訊 IG 小編會直接回你 ✓";
      }
      // 重複報名：不新增資料，提示已報過並再次顯示場地
      if (data.already) {
        document.getElementById("done-title").textContent = "你早就報好了！";
        document.getElementById("done-sub").innerHTML = "這筆是你之前的報名，<strong>一直都在名單上</strong>。<br>完全不用再報一次，場地資訊在下面。";
        document.getElementById("done-next-text").innerHTML = "你的名額<strong>一直都在</strong>，不用做任何事；<br>有問題私訊 IG 小編會直接回你 ✓";
      }
      // 報名成功揭露場地：顯示地點與導航
      if (data.event && (data.event.location || data.event.mapUrl)) {
        const ev = data.event;
        $("done-venue").hidden = false;
        $("venue-title").textContent = `${fmtDate(ev.date)} ${ev.title}　${ev.time || ""}`;
        $("venue-loc").textContent = ev.location || "";
        if (ev.mapUrl) {
          $("venue-nav").hidden = false;
          $("venue-nav").href = ev.mapUrl;
        }
      }
      // 人數到門檻的軟提醒（正取，名額保留，只是先說可能分流）
      if (data.heatNote && !data.waitlisted && !data.already) {
        const sub = document.getElementById("done-sub");
        sub.appendChild(document.createElement("br"));
        const note = document.createElement("span");
        note.style.fontSize = "0.9em";
        note.textContent = data.heatNote;
        sub.appendChild(note);
      }
      // 場次自訂完成文案（如：以 LINE 聯繫為準）
      if (data.event && data.event.doneNote && !data.already) {
        document.getElementById("done-sub").innerHTML = "";
        document.getElementById("done-sub").textContent = data.event.doneNote;
      }
      // 先匯款場：揭露轉帳資訊（只有報名成功才看得到）
      if (data.event && data.event.prepay) {
        const p = data.event.prepay;
        $("done-pay").hidden = false;
        $("pay-bank").textContent = p.bank || "";
        $("pay-account").textContent = p.account || "";
        $("pay-name").textContent = p.name ? "戶名：" + p.name : "";
        $("pay-copy").addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(p.account || "");
            $("pay-copy").textContent = "已複製 ✓";
            setTimeout(() => { $("pay-copy").textContent = "複製帳號"; }, 2000);
          } catch (err) {}
        });
      }
      // 報名成功的即時回饋：鈴鐺紅點立刻亮、完成頁給「看我的報名」入口
      const loggedIn = !!(window.letmeuse && window.letmeuse.user);
      if (loggedIn && window.__wemeetBellRefresh) setTimeout(window.__wemeetBellRefresh, 600);
      $("done-track-member").hidden = !loggedIn;
      $("done-track-guest").hidden = loggedIn;
      // 會員沒頭貼 → 完成頁推一把（Chill 友牆/Quickky 名片都靠它）
      if (loggedIn && !window.letmeuse.user.avatar) {
        $("done-avatar").hidden = false;
        $("btn-avatar").onclick = () => window.letmeuse.openProfile();
      }
      if (!loggedIn) {
        // 一鍵入會用：留住剛送出的資料，入會後直接寫進會員檔案
        submittedProfile = {
          nickname: $("f-name").value.trim(),
          contact: $("f-contact").value.trim() || $("f-phone").value.trim(),
          age: parseInt($("f-age").value, 10) || 0,
          igHandle: $("f-ig").value.trim(),
        };
      }
      // 場次自帶的完成頁推薦卡（例：讀書場推 HappyBook）
      const promoEv = currentEvent();
      if (promoEv && promoEv.donePromo && promoEv.donePromo.url) {
        $("promo-kicker").textContent = promoEv.donePromo.kicker || "推薦給你";
        $("promo-text").textContent = promoEv.donePromo.text || "";
        $("promo-btn").textContent = promoEv.donePromo.btn || "看看 →";
        $("promo-btn").href = promoEv.donePromo.url;
        $("done-promo").hidden = false;
      }
      showDone();
    } else {
      setMsg(data.error || "送出失敗，再試一次");
    }
  } catch (err) {
    setMsg("連線失敗，再試一次");
  } finally {
    btn.disabled = false;
  }
};

$("btn-next").addEventListener("click", () => {
  const problem = validate(flow[flowPos]);
  if (problem) {
    setMsg(problem);
    return;
  }
  if (flowPos === flow.length - 1) {
    submit();
    return;
  }
  flowPos += 1;
  applyFlow();
});

$("btn-prev").addEventListener("click", () => {
  flowPos = Math.max(0, flowPos - 1);
  applyFlow();
});

applyFlow();
loadEvents();
prefillFromMember();


/* ---------- 已報名查場地 ---------- */
document.getElementById("lu-btn").addEventListener("click", async () => {
  const box = document.getElementById("lu-result");
  box.textContent = "";
  const contact = document.getElementById("lu-contact").value.trim();
  if (!contact) return;
  try {
    const res = await fetch("/api/venue-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "查詢失敗");
    if (!(data.found || []).length) {
      const p = document.createElement("p");
      p.className = "lu-none";
      p.textContent = "查不到報名紀錄，確認一下輸入的是報名時填的聯絡方式";
      box.appendChild(p);
      return;
    }
    data.found.forEach((ev) => {
      const item = document.createElement("div");
      item.className = "lu-item";
      const t = document.createElement("p");
      t.innerHTML = "<strong>" + fmtDate(ev.date) + " " + ev.title + "</strong>　" + (ev.time || "");
      item.appendChild(t);
      const loc = document.createElement("p");
      loc.textContent = ev.location || "場地確認中，確定後會通知";
      item.appendChild(loc);
      if (ev.mapUrl) {
        const a = document.createElement("a");
        a.href = ev.mapUrl;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "開啟導航 →";
        item.appendChild(a);
      }
      box.appendChild(item);
    });
  } catch (err) {
    const p = document.createElement("p");
    p.className = "lu-none";
    p.textContent = err.message;
    box.appendChild(p);
  }
});
