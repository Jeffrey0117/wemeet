// 關於我：Jeffrey 在 Quickky 的名片、自介卡、其他卡片，用官網自己的樣子排
(() => {
  const $ = (id) => document.getElementById(id);
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  // Quickky 的卡片內容是 markdown，只排文字和圖片（其他種類的區塊留給 Quickky 本身）
  const renderBlocks = (blocks) =>
    (blocks || [])
      .map((b) => {
        if (b.type === "text" && b.content) return renderMd(String(b.content));
        if (b.type === "image" && /^https:\/\//.test(b.url || "")) return renderMd(`![](${b.url})`);
        return "";
      })
      .join("");

  const card = (c) => {
    const a = mk("a", "ab-card");
    a.href = c.url;
    a.target = "_blank";
    a.rel = "noopener";
    if (c.image) {
      const img = mk("img", "ab-card-img");
      img.src = c.image;
      img.alt = "";
      img.loading = "lazy";
      a.appendChild(img);
    }
    const body = mk("div", "ab-card-body");
    body.appendChild(mk("p", "ab-card-title", `${c.emoji ? c.emoji + " " : ""}${c.title}`));
    if (c.excerpt) body.appendChild(mk("p", "ab-card-text", c.excerpt));
    a.appendChild(body);
    return a;
  };

  fetch("/api/about")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      const { profile, intro, cards, quickkyUrl } = data;
      if (profile.displayName) $("ab-real").textContent = profile.displayName;
      if (profile.bio) $("ab-bio").textContent = profile.bio;
      if (intro) {
        $("ab-intro-title").textContent = `${intro.emoji ? intro.emoji + " " : ""}${intro.title}`;
        $("ab-intro-body").innerHTML = renderBlocks(intro.blocks);
        $("ab-intro").hidden = false;
      }
      if (cards && cards.length) {
        cards.forEach((c) => $("ab-cards").appendChild(card(c)));
        $("ab-quickky").href = quickkyUrl;
        $("ab-cards-wrap").hidden = false;
      }
    })
    .catch(() => {});
})();
