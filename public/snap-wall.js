// 投影照片牆：每 3 秒抓新照片；點照片右上角 ✕ 不發這張；按「發到 Threads」整批經 PooPi 發出去。
(() => {
  const eventId = (location.pathname.match(/^\/e\/([a-z0-9-]+)\//) || [])[1];
  const KEY = "wemeet_admin_token";
  const $ = (id) => document.getElementById(id);
  const api = "/api/admin/snap/" + eventId;
  let token = localStorage.getItem(KEY) || "";
  let shown = null;
  let sending = false;

  const CAPTION = "我們正在小聚!! 🥤\n這篇的照片，全是現場大家剛剛拍的，由程式自己發出去😂\n\n(留言續👇)";

  const call = (url, body) =>
    fetch(url, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  const showLogin = () => {
    $("app").hidden = true;
    $("login").hidden = false;
  };

  const drawQr = (code) => {
    const url = `${location.origin}/e/${eventId}/snap?c=${code}`;
    const qr = window.qrcode(0, "M");
    qr.addData(url);
    qr.make();
    $("qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
    $("code").textContent = `通關碼 ${code}`;
  };

  const drawGrid = (photos) => {
    const key = photos.map((p) => p.id + (p.hidden ? "h" : "")).join();
    if (key === shown) return;
    shown = key;
    const grid = $("grid");
    if (!photos.length) {
      grid.innerHTML = '<p class="wall__empty">還沒有照片，第一張給你拍 👀</p>';
      return;
    }
    grid.replaceChildren(
      ...[...photos].reverse().map((p) => {
        const fig = document.createElement("figure");
        fig.className = "wall__ph" + (p.hidden ? " is-hidden" : "");
        const img = document.createElement("img");
        img.src = p.url;
        img.alt = "";
        img.loading = "lazy";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.title = p.hidden ? "這張要發" : "這張不要發";
        btn.textContent = p.hidden ? "↺" : "✕";
        btn.onclick = async () => {
          await call(api + "/hide", { photo: p.id, hidden: !p.hidden });
          refresh();
        };
        fig.append(img, btn);
        return fig;
      })
    );
  };

  const drawPosted = (posted) => {
    const box = $("state");
    if (!posted) return;
    $("go").disabled = true;
    $("go").textContent = "已經發了";
    box.hidden = false;
    if (posted.status === "posted") box.innerHTML = `發出去了 ✓<a href="${posted.url || "#"}" target="_blank" rel="noopener">打開 Threads 看 →</a>`;
    else if (posted.status === "failed") box.textContent = "發送失敗：" + (posted.error || "到 PooPi 看看");
    else box.textContent = `發送中… ${posted.count} 張照片`;
  };

  const refresh = async () => {
    const res = await call(api).catch(() => null);
    if (!res) return;
    if (res.status === 401 || res.status === 403) return showLogin();
    const data = await res.json();
    $("login").hidden = true;
    $("app").hidden = false;
    if (!$("qr").firstChild) drawQr(data.code);
    $("count").textContent = data.photos.filter((p) => !p.hidden).length;
    drawGrid(data.photos);
    if (!sending) {
      $("go").textContent = data.posted ? "已經發了" : `發到 Threads（${data.willPost} 張）`;
      $("go").disabled = !!data.posted || data.willPost === 0;
    }
    drawPosted(data.posted);
  };

  const nextEventReply = async () => {
    const res = await fetch("/api/events").catch(() => null);
    const list = res && res.ok ? await res.json() : [];
    const events = Array.isArray(list) ? list : list.events || [];
    const me = events.find((e) => e.id === eventId);
    const next = events
      .filter((e) => e.status === "open" && me && e.date > me.date)
      .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    const thanks = "謝謝今晚每一位來的揪咖🙏";
    if (!next) return thanks;
    const [, m, d] = next.date.split("-");
    return `${thanks}\n\n沒跟到的，下一場 ${Number(m)}/${Number(d)} 19:00 台中\n報名 👉 ${location.origin}/e/${next.id}`;
  };

  $("go").onclick = async () => {
    if (sending || !confirm("把牆上的照片發到揪可樂的 Threads？")) return;
    sending = true;
    $("go").disabled = true;
    $("go").textContent = "發送中…";
    const res = await call(api + "/post", { caption: $("caption").value, replies: [$("reply").value] }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : { error: "連不上網站" };
    sending = false;
    if (!res || !res.ok) {
      alert(out.error || "沒發出去，再按一次");
      $("go").disabled = false;
    }
    refresh();
  };

  $("enter").onclick = () => {
    token = $("token").value.trim();
    localStorage.setItem(KEY, token);
    refresh();
  };

  $("caption").value = CAPTION;
  nextEventReply().then((text) => ($("reply").value = text));
  if (!eventId) document.body.textContent = "網址不對";
  else if (!token) showLogin();
  else refresh();
  setInterval(() => token && refresh(), 3000);
})();
