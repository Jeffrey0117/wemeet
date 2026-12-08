// 1 元紅茶：問卷 → 發文 → 兌換號碼；沒開/領完就導去下一場小聚
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = "tea-claim-id";
  const WEEK = "日一二三四五六";
  const preview = new URLSearchParams(location.search).has("preview");
  let cfg = {};

  const show = (id) => ["off", "gate", "step1", "step2", "step3"].forEach((s) => ($(s).hidden = s !== id));
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const dayLabel = (date) => {
    if (!date) return "";
    if (date === today()) return "今天";
    const d = new Date(date + "T00:00:00+08:00");
    return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
  };
  // 對外只寫區域；確切門市拿到號碼才顯示

  const api = async (path, body) => {
    const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "出錯了，再試一次");
    return data;
  };

  const copyText = () => {
    return [
      "台中第一質感小聚「揪可樂」1元紅茶！🔥",
      "",
      "人到現場填 30 秒 AI 問卷、發一篇打卡，就能用1元換一杯紅茶。",
      "",
      "🥤 領完截止，想要的私訊 Threads @we_i_meet",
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
        const { claim } = await api("/api/tea/claim", { code: sessionStorage.getItem("tea-code") || "", handle: f.handle.value, answers });
        localStorage.setItem(KEY, claim.id);
        goStep(claim);
      } catch (err) {
        $("msg1").textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
  };

  /* ---------- 第 2 步：文案、打卡、貼回網址 ---------- */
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
      $("ticketWho").textContent = "@" + claim.handle;
      $("ticketWhere").textContent = `${dayLabel(cfg.date)} ${cfg.time || ""}\n📍 ${claim.place || "揪編會私訊你地點"}`.trim();
      show("step3");
    } else {
      setupStep2(claim);
      show("step2");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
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
        b.textContent = `${dayLabel(e.date)} ${e.time || ""}・報名 →`;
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
    $("gateForm").onsubmit = async (ev) => {
      ev.preventDefault();
      const code = ev.target.code.value.trim();
      $("msg0").textContent = "";
      try {
        await api("/api/tea/code", { code });
        sessionStorage.setItem("tea-code", code);
        show("step1");
      } catch (err) {
        $("msg0").textContent = err.message;
      }
    };
    show(sessionStorage.getItem("tea-code") ? "step1" : "gate");
  };

  init();
})();
