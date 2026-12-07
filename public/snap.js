// 現場傳照片：手機選圖 → 先在手機縮小轉成 JPG（iPhone 的 HEIC 也一樣）→ 一張一張傳上去。
(() => {
  const eventId = (location.pathname.match(/^\/e\/([a-z0-9-]+)\//) || [])[1];
  const code = new URLSearchParams(location.search).get("c") || "";
  const msg = document.getElementById("msg");
  const mine = document.getElementById("mine");
  const pick = document.getElementById("pick");
  const MAX_SIDE = 1600;

  const say = (text, bad) => {
    msg.textContent = text;
    msg.classList.toggle("is-bad", !!bad);
  };

  if (!eventId || !code) say("這個網址少了通關碼，請重新掃大螢幕上的 QR code。", true);

  const loadImage = (file) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, done: () => URL.revokeObjectURL(url) });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("讀不到這張照片"));
      };
      img.src = url;
    });

  const toJpeg = async (file) => {
    const { img, done } = await loadImage(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    done();
    return canvas.toDataURL("image/jpeg", 0.86);
  };

  const addThumb = (src) => {
    const fig = document.createElement("figure");
    fig.className = "snap__thumb is-sending";
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    fig.appendChild(img);
    mine.prepend(fig);
    return fig;
  };

  const send = async (file) => {
    const data = await toJpeg(file);
    const fig = addThumb(data);
    const res = await fetch("/api/snap/" + eventId, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ c: code, data }),
    });
    const out = await res.json().catch(() => ({}));
    fig.classList.remove("is-sending");
    if (!res.ok) {
      fig.classList.add("is-failed");
      throw new Error(out.error || "上傳失敗，再試一次");
    }
    fig.classList.add("is-done");
  };

  pick.addEventListener("change", async () => {
    const files = [...pick.files];
    pick.value = "";
    if (!files.length || !eventId || !code) return;
    let ok = 0;
    for (const [i, file] of files.entries()) {
      say(`上傳中… ${i + 1} / ${files.length}`);
      try {
        await send(file);
        ok += 1;
      } catch (err) {
        say(err.message, true);
        return;
      }
    }
    say(ok > 1 ? `傳好了 ${ok} 張！看一下大螢幕 👀` : "傳好了！看一下大螢幕 👀");
  });
})();
