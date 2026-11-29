// 會員中心「我的信箱」：文章裡領過的筆記都寄到這裡，在這裡下載。
(() => {
  const download = async (gift, btn) => {
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "下載中…";
    try {
      const res = await fetch("/api/me/gifts/" + encodeURIComponent(gift.slug) + "/download", { headers: lmuAuthHeaders() });
      if (!res.ok) {
        const out = await res.json().catch(() => ({}));
        throw new Error(out.error || "下載失敗，再試一次");
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = gift.title + ".pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      btn.textContent = label;
    } catch (err) {
      btn.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };

  const row = (g) => {
    const item = document.createElement("div");
    item.className = "inbox-item";
    const info = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = g.title;
    const meta = document.createElement("span");
    meta.textContent = String(g.claimedAt).slice(0, 10) + "・";
    const src = document.createElement("a");
    src.href = "/blog/" + encodeURIComponent(g.slug);
    src.textContent = "原文";
    meta.appendChild(src);
    info.append(title, meta);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary";
    btn.textContent = g.ready ? "下載 PDF" : "準備中";
    btn.disabled = !g.ready;
    btn.addEventListener("click", () => download(g, btn));
    item.append(info, btn);
    return item;
  };

  window.loadInbox = async () => {
    const box = document.getElementById("inbox");
    const list = document.getElementById("inbox-list");
    if (!box || !list) return;
    try {
      const res = await fetch("/api/me/gifts", { headers: lmuAuthHeaders() });
      if (!res.ok) return;
      const { gifts = [] } = await res.json();
      list.textContent = "";
      gifts.forEach((g) => list.appendChild(row(g)));
      box.hidden = gifts.length === 0;
      if (!box.hidden && location.hash === "#inbox") box.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {}
  };
})();
