// 會員中心「我的信箱」：文章裡領過的東西都寄到這裡，點開就能看。
window.loadInbox = async () => {
  const box = document.getElementById("inbox");
  const list = document.getElementById("inbox-list");
  if (!box || !list) return;
  try {
    const res = await fetch("/api/me/gifts", { headers: lmuAuthHeaders() });
    if (!res.ok) return;
    const { gifts = [] } = await res.json();
    list.textContent = "";
    gifts.forEach((g, i) => {
      const item = document.createElement("details");
      item.className = "inbox-item";
      const head = document.createElement("summary");
      const title = document.createElement("b");
      title.textContent = g.title;
      const when = document.createElement("span");
      when.textContent = String(g.claimedAt).slice(0, 10);
      head.append(title, when);
      const body = document.createElement("div");
      body.className = "po-body inbox-body";
      body.innerHTML = g.md ? renderMd(g.md) : "<p>這份已經下架了。</p>";
      const src = document.createElement("a");
      src.className = "inbox-src";
      src.href = "/blog/" + encodeURIComponent(g.slug);
      src.textContent = "回到原文 →";
      body.appendChild(src);
      item.append(head, body);
      if (i === 0 && location.hash === "#inbox") item.open = true;
      list.appendChild(item);
    });
    box.hidden = gifts.length === 0;
    if (!box.hidden && location.hash === "#inbox") box.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {}
};
