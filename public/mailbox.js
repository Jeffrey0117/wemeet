// 首頁「揪可樂信箱」：投信、顯示已回覆的便利貼
(() => {
  const form = document.getElementById("mail-form");
  const wall = document.getElementById("mail-wall");
  const msg = document.getElementById("mail-msg");
  if (!form || !wall) return;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const note = (item) => {
    const card = mk("article", "hv-note");
    const q = mk("p", "hv-note-q");
    q.append(mk("b", null, "Q"), document.createTextNode(item.q));
    card.append(q, mk("p", "hv-note-who", "— " + item.nick));
    const a = mk("p", "hv-note-a");
    a.append(mk("b", null, "揪可樂"), document.createTextNode(item.answer));
    card.append(a);
    return card;
  };

  const loadWall = async () => {
    const res = await fetch("/api/mailbox");
    const { items = [] } = await res.json();
    wall.textContent = "";
    items.forEach((it) => wall.appendChild(note(it)));
    wall.hidden = items.length === 0;
  };

  const say = (text, ok) => {
    msg.textContent = text;
    msg.className = "hv-mail-msg " + (ok ? "is-ok" : "is-err");
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    const data = Object.fromEntries(new FormData(form));
    if (String(data.q || "").trim().length < 4) return say("多寫幾個字嘛", false);
    btn.disabled = true;
    try {
      const res = await fetch("/api/mailbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "沒送出去，再試一次");
      form.reset();
      say("收到了！回覆後會貼在下面。", true);
    } catch (err) {
      say(err.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  loadWall().catch(() => { wall.hidden = true; });
})();
