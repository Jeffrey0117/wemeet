// 揪咖中心「我的揪咖」：交換過名片的人（在哪場認識、加 LINE、看名片、刪除）
window.loadMyKakas = async () => {
  const box = document.getElementById("kakas-list");
  const sec = document.getElementById("my-kakas");
  if (!box || !sec) return;
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  let kakas = [];
  try {
    const res = await fetch("/api/me/kakas", { headers: lmuAuthHeaders() });
    if (res.ok) kakas = (await res.json()).kakas || [];
  } catch (err) {}
  box.textContent = "";
  if (!kakas.length) {
    box.appendChild(mk("p", "mc-hint", "還沒有交換過名片。小聚現場掃對方的名片 QR，按「交換名片」就會存到這裡。"));
    return;
  }
  kakas.forEach((k) => {
    const row = mk("div", "mk-row");
    const ava = k.avatar ? mk("img", "mk-ava") : mk("span", "mk-ava mk-ava--blank", k.nickname.slice(0, 1));
    if (k.avatar) {
      ava.src = k.avatar;
      ava.alt = "";
      ava.loading = "lazy";
    }
    const info = mk("div", "mk-info");
    info.appendChild(mk("b", null, k.nickname));
    const sub = [k.job, k.city].filter(Boolean).join("・");
    if (sub) info.appendChild(mk("span", null, sub));
    if (k.met) info.appendChild(mk("span", "mk-met", "在 " + k.met + " 認識"));
    const acts = mk("div", "mk-acts");
    if (k.lineUrl) {
      const line = mk("a", "mk-line", "加 LINE");
      line.href = k.lineUrl;
      line.target = "_blank";
      line.rel = "noopener";
      acts.appendChild(line);
    }
    const view = mk("a", "mk-view", "名片");
    view.href = "/@" + encodeURIComponent(k.slug);
    view.target = "_blank";
    const del = mk("button", "linklike", "刪除");
    del.type = "button";
    del.addEventListener("click", async () => {
      if (!confirm(`把 ${k.nickname} 從我的揪咖刪掉？刪了彼此就看不到 LINE。`)) return;
      const res = await fetch("/api/me/kakas/" + encodeURIComponent(k.slug), { method: "DELETE", headers: lmuAuthHeaders() });
      if (res.ok) window.loadMyKakas();
    });
    acts.append(view, del);
    row.append(ava, info, acts);
    box.appendChild(row);
  });
};
