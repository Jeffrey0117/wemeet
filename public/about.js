// 關於我：把 Jeffrey 的 Quickky 個人頁（嵌入版）整塊放進來。
// 框的高度跟著 Quickky 回報的長；點卡片在這頁的彈窗裡開。
(() => {
  const frame = document.getElementById("ab-qk");
  const dialog = document.getElementById("ab-card-dialog");
  const cardFrame = document.getElementById("ab-card-frame");
  if (!frame) return;
  let origin = "";

  const withEmbed = (url) => url + (url.includes("?") ? "&" : "?") + "embed=1";

  window.addEventListener("message", (e) => {
    if (!origin || e.origin !== origin || !e.data || typeof e.data !== "object") return;
    if (e.data.type === "quickky:height" && e.data.h > 0) {
      frame.style.height = Math.ceil(e.data.h) + "px";
    }
    if (e.data.type === "quickky:open" && typeof e.data.url === "string" && e.data.url.startsWith(origin + "/")) {
      cardFrame.src = e.data.url;
      if (dialog.showModal) dialog.showModal();
      else window.open(e.data.url, "_blank", "noopener");
    }
  });

  const close = () => {
    dialog.close();
    cardFrame.src = "about:blank";
  };
  dialog.querySelector("[data-close]").addEventListener("click", close);
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close();
  });

  fetch("/api/about")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      if (data.introMd) {
        const intro = document.getElementById("ab-intro");
        intro.innerHTML = renderMd(data.introMd);
        intro.hidden = false;
        document.getElementById("ab-qk-label").hidden = false;
      }
      if (!data.quickkyUrl) return;
      origin = new URL(data.quickkyUrl).origin;
      frame.src = withEmbed(data.quickkyUrl);
    })
    .catch(() => {});
})();
