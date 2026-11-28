// 首頁「投稿給揪可樂」：寫、投稿；下面刊出選中的稿
(() => {
  const MIN = 20;
  const form = document.getElementById("mail-form");
  const wall = document.getElementById("mail-wall");
  const msg = document.getElementById("mail-msg");
  const count = document.getElementById("mail-count");
  if (!form || !wall) return;
  const letter = form.elements.q;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  /* 字數 */
  const updateCount = () => {
    const n = letter.value.trim().length;
    count.textContent = n < MIN ? `還差 ${MIN - n} 個字` : `${n} 字`;
    count.classList.toggle("is-ok", n >= MIN);
  };
  letter.addEventListener("input", updateCount);

  /* 刊出的稿 */
  const note = (item) => {
    const card = mk("article", "hv-note");
    if (item.topic) card.appendChild(mk("p", "hv-note-topic", item.topic));
    card.appendChild(mk("p", "hv-note-q", item.q));
    card.appendChild(mk("p", "hv-note-who", "— " + item.nick));
    const a = mk("p", "hv-note-a");
    a.append(mk("b", null, "揪可樂回應"), document.createTextNode(item.answer));
    card.appendChild(a);
    return card;
  };
  const loadWall = async () => {
    const { items = [] } = await (await fetch("/api/mailbox")).json();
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
    if (letter.value.trim().length < MIN) return say(`再多寫一點，至少 ${MIN} 個字`, false);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      const res = await fetch("/api/mailbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "沒投出去，再試一次");
      form.reset();
      updateCount();
      say("投稿成功，謝謝你！選中的會刊在這裡。", true);
    } catch (err) {
      say(err.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  updateCount();
  loadWall().catch(() => { wall.hidden = true; });
})();
