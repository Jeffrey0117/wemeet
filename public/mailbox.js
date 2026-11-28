// 首頁「寫一封信給揪可樂」：挑引導題、寫信、寄出；下面貼已回覆的信
(() => {
  const MIN = 20;
  const form = document.getElementById("mail-form");
  const wall = document.getElementById("mail-wall");
  const msg = document.getElementById("mail-msg");
  const topics = document.getElementById("mail-topics");
  const topicLine = document.getElementById("mail-topic");
  const count = document.getElementById("mail-count");
  if (!form || !wall) return;
  const letter = form.elements.q;
  const topicInput = form.elements.topic;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  /* 引導題：點一下帶進信紙，再點一下取消 */
  const setTopic = (text) => {
    topicInput.value = text;
    topicLine.textContent = text;
    topicLine.hidden = !text;
    topics.querySelectorAll("button").forEach((b) => b.classList.toggle("is-on", b.textContent === text));
    if (text) letter.focus();
  };
  topics.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) setTopic(topicInput.value === b.textContent ? "" : b.textContent);
  });

  /* 字數 */
  const updateCount = () => {
    const n = letter.value.trim().length;
    count.textContent = n < MIN ? `還差 ${MIN - n} 個字` : `${n} 字`;
    count.classList.toggle("is-ok", n >= MIN);
  };
  letter.addEventListener("input", updateCount);

  /* 已回覆的信 */
  const note = (item) => {
    const card = mk("article", "hv-note");
    if (item.topic) card.appendChild(mk("p", "hv-note-topic", item.topic));
    card.appendChild(mk("p", "hv-note-q", item.q));
    card.appendChild(mk("p", "hv-note-who", "— " + item.nick));
    const a = mk("p", "hv-note-a");
    a.append(mk("b", null, "揪可樂回信"), document.createTextNode(item.answer));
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
      if (!res.ok) throw new Error(out.error || "沒寄出去，再試一次");
      form.reset();
      setTopic("");
      updateCount();
      say("寄出了，謝謝你寫這封信。我會認真讀、認真回。", true);
    } catch (err) {
      say(err.message, false);
    } finally {
      btn.disabled = false;
    }
  });

  updateCount();
  loadWall().catch(() => { wall.hidden = true; });
})();
