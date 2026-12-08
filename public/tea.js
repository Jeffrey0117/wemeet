// 1 元紅茶：問卷 → 發文 → 兌換號碼；沒開/領完就導去下一場小聚
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = "tea-claim-id";
  const URL_TEA = "https://wemeet.pipee.tw/tea";
  const WEEK = "日一二三四五六";
  const preview = new URLSearchParams(location.search).has("preview");
  let cfg = {};

  const show = (id) => ["off", "step1", "step2", "step3"].forEach((s) => ($(s).hidden = s !== id));
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const dayLabel = (date) => {
    if (!date) return "";
    if (date === today()) return "今晚";
    const d = new Date(date + "T00:00:00+08:00");
    return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
  };
  // 對外只寫區域；確切門市拿到號碼才顯示
  const place = () => `${cfg.area || "台中"}（完成任務後顯示門市）`;

  const api = async (path, body) => {
    const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "出錯了，再試一次");
    return data;
  };

  const copyText = () => {
    const when = dayLabel(cfg.date);
    return [
      `台中${when === "今晚" ? "今晚" : when}居然有1元紅茶！🔥`,
      "",
      "揪可樂正在舉辦限時紅茶優惠活動，完成簡單的 AI 問卷及社群分享，就能用1元購買紅茶。",
      "",
      `⏰ ${when} ${cfg.time || ""}`.trim(),
      `🥤 限量${cfg.limit || 30}杯，領完即止`,
      `📍 ${place()}`,
      "",
      `活動網址：${URL_TEA}`,
      "",
      "@we_i_meet",
      "",
      "#台中 #台中美食 #揪可樂",
      "（本篇為1元紅茶優惠兌換貼文）",
    ].join("\n");
  };

  /* ---------- 第 1 步：問卷 ---------- */
  const renderSurvey = (survey) => {
    const box = $("questions");
    box.textContent = "";
    survey.forEach((q) => {
      const fs = document.createElement("fieldset");
      fs.className = "tea-q";
      const lg = document.createElement("legend");
      lg.textContent = q.label;
      const chips = document.createElement("div");
      chips.className = "tea-chips";
      q.options.forEach((opt) => {
        const lb = document.createElement("label");
        const input = document.createElement("input");
        input.type = q.multi ? "checkbox" : "radio";
        input.name = q.key;
        input.value = opt;
        const sp = document.createElement("span");
        sp.textContent = opt;
        lb.append(input, sp);
        chips.appendChild(lb);
      });
      fs.append(lg, chips);
      box.appendChild(fs);
    });
    $("survey").onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const answers = Object.fromEntries(
        survey.map((q) => {
          const picked = [...f.querySelectorAll(`input[name="${q.key}"]:checked`)].map((x) => x.value);
          return [q.key, q.multi ? picked : picked[0] || ""];
        })
      );
      const btn = f.querySelector("button");
      btn.disabled = true;
      $("msg1").textContent = "";
      try {
        const { claim } = await api("/api/tea/claim", { name: f.name.value, handle: f.handle.value, answers });
        localStorage.setItem(KEY, claim.id);
        goStep(claim);
      } catch (err) {
        $("msg1").textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
  };

  /* ---------- 第 2 步：文案、圖卡、貼回網址 ---------- */
  const setupStep2 = (claim) => {
    const text = copyText();
    $("copyText").value = text;
    $("threadsBtn").href = "https://www.threads.net/intent/post?text=" + encodeURIComponent(text);
    $("copyBtn").onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch (err) {
        $("copyText").select();
        document.execCommand("copy");
      }
      $("copyBtn").textContent = "複製好了 ✓";
    };
    $("cardBtn").onclick = downloadCard;
    $("postBtn").onclick = async () => {
      $("postBtn").disabled = true;
      $("msg2").textContent = "";
      try {
        const r = await api(`/api/tea/claim/${claim.id}/post`, { postUrl: $("postUrl").value });
        goStep(r.claim);
      } catch (err) {
        $("msg2").textContent = err.message;
      } finally {
        $("postBtn").disabled = false;
      }
    };
  };

  const goStep = (claim) => {
    if (claim.no) {
      $("ticketNo").textContent = "No." + String(claim.no).padStart(2, "0");
      $("ticketWho").textContent = `${claim.name}（@${claim.handle}）`;
      $("ticketWhere").textContent = `${dayLabel(cfg.date)} ${cfg.time || ""}\n📍 ${claim.place || "揪編會私訊你地點"}`.trim();
      show("step3");
    } else {
      setupStep2(claim);
      show("step2");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* ---------- 圖卡（1080×1920，Threads、IG 限動都能用） ---------- */
  const loadImg = (src) =>
    new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = src;
    });

  const drawCard = async () => {
    const c = $("card");
    const g = c.getContext("2d");
    const W = c.width;
    const serif = '"Noto Serif TC","Songti TC","PMingLiU",serif';
    const sans = '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
    g.fillStyle = "#2a1a14";
    g.fillRect(0, 0, W, c.height);
    g.textAlign = "center";
    g.fillStyle = "#e8a27c";
    g.font = `700 52px ${sans}`;
    g.fillText(`台中・${dayLabel(cfg.date) || "限時"}・限量 ${cfg.limit || 30} 杯`, W / 2, 330);
    g.font = `900 360px ${serif}`;
    g.fillText("1 元", W / 2, 720);
    g.fillStyle = "#faf3e7";
    g.font = `900 220px ${serif}`;
    g.fillText("紅茶", W / 2, 990);
    g.font = `500 54px ${sans}`;
    g.fillText("填 30 秒 AI 問卷＋發一篇 Threads", W / 2, 1160);
    g.fillText("就能用 1 元換一杯", W / 2, 1240);
    g.fillStyle = "#cbb9a8";
    g.font = `500 46px ${sans}`;
    g.fillText(`⏰ ${cfg.time || ""}`, W / 2, 1390);
    g.fillText(`📍 ${place()}`, W / 2, 1460);
    g.fillStyle = "#c1622f";
    g.fillRect(140, 1560, W - 280, 130);
    g.fillStyle = "#fff";
    g.font = `700 56px ${sans}`;
    g.fillText("wemeet.pipee.tw/tea", W / 2, 1645);
    g.fillStyle = "#e8a27c";
    g.font = `700 44px ${sans}`;
    g.fillText("揪可樂 @we_i_meet", W / 2, 1800);
    const logo = await loadImg("/logo-sm.png");
    if (logo) {
      const h = 110;
      const w = (logo.width / logo.height) * h;
      g.drawImage(logo, (W - w) / 2, 110, w, h);
    }
    return c;
  };

  const downloadCard = async () => {
    const c = await drawCard();
    c.toBlob(async (blob) => {
      const file = new File([blob], "1元紅茶-揪可樂.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (err) {}
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, "image/png");
  };

  /* ---------- 沒開、領完：下一場小聚 ---------- */
  const renderOff = async (status) => {
    $("offTitle").textContent = status === "soldout" ? "這次的紅茶領完了 🙏" : "這次的 1 元紅茶結束了";
    show("off");
    try {
      const { events } = await api("/api/events");
      const next = (events || []).filter((e) => !e.past && e.status === "open").slice(0, 3);
      const box = $("nextEvents");
      box.textContent = "";
      next.forEach((e) => {
        const a = document.createElement("a");
        a.href = "/e/" + encodeURIComponent(e.id);
        const b = document.createElement("b");
        b.textContent = `${dayLabel(e.date).replace("今晚", "今天")} ${e.time || ""}・報名 →`;
        a.append(b, document.createTextNode(e.title));
        box.appendChild(a);
      });
    } catch (err) {}
  };

  const init = async () => {
    let data;
    try {
      data = await api("/api/tea");
    } catch (err) {
      renderOff("off");
      return;
    }
    cfg = preview && data.status === "off" ? { ...data.config, date: data.config.date || today(), time: data.config.time || "19:00–21:00" } : data.config;
    const status = preview && data.status === "off" ? "open" : data.status;
    const when = [dayLabel(cfg.date), cfg.time].filter(Boolean).join(" ");
    $("meta").textContent = status === "open" ? `${when}\n📍 ${place()}\n還剩 ${preview ? cfg.limit || 30 : data.left} 杯` : "";
    renderSurvey(data.survey || []);

    const saved = localStorage.getItem(KEY);
    if (saved) {
      try {
        const { claim } = await api("/api/tea/claim/" + encodeURIComponent(saved));
        if (claim.no || status === "open") return goStep(claim);
      } catch (err) {
        localStorage.removeItem(KEY);
      }
    }
    if (status !== "open") return renderOff(status);
    show("step1");
  };

  init();
})();
