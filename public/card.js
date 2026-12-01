// 揪咖名片頁 /@名字：頭貼、暱稱、職業地區、一句話、IG / Quickky、參加過幾場、現場掃的 QR 碼
(() => {
  const card = window.__CARD__;
  const root = document.getElementById("kc-root");
  if (!card || !root) return;

  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const link = (className, text, href) => {
    const a = mk("a", className, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };
  const pageUrl = location.origin + "/@" + card.slug;

  const box = mk("article", "kc-card");
  const head = mk("div", "kc-head");
  if (card.avatar) {
    const img = mk("img", "kc-avatar");
    img.src = card.avatar;
    img.alt = card.nickname;
    head.appendChild(img);
  } else {
    head.appendChild(mk("div", "kc-avatar kc-avatar--blank", card.nickname.slice(0, 1)));
  }
  head.appendChild(mk("span", "kc-badge", "揪咖"));
  box.appendChild(head);

  box.appendChild(mk("h1", "kc-name", card.nickname));
  const where = [card.job, card.city].filter(Boolean).join("・");
  if (where) box.appendChild(mk("p", "kc-where", where));
  if (card.bio) box.appendChild(mk("p", "kc-bio", card.bio));

  const facts = mk("div", "kc-facts");
  if (card.meetups > 0) facts.appendChild(mk("span", null, `參加過 ${card.meetups} 場小聚`));
  if (card.since) facts.appendChild(mk("span", null, `${card.since.replace("-", " 年 ")} 月成為揪咖`));
  if (facts.children.length) box.appendChild(facts);

  // 商業交流：我提供／我在找
  if (card.offer || card.seek) {
    const biz = mk("div", "kc-biz");
    if (card.offer) {
      const cell = mk("div", "kc-biz-cell");
      cell.append(mk("span", "kc-biz-h", "我提供"), mk("p", null, card.offer));
      biz.appendChild(cell);
    }
    if (card.seek) {
      const cell = mk("div", "kc-biz-cell kc-biz-cell--seek");
      cell.append(mk("span", "kc-biz-h", "我在找"), mk("p", null, card.seek));
      biz.appendChild(cell);
    }
    box.appendChild(biz);
  }

  // 連結：一條一顆大按鈕，貼什麼平台就配什麼圖示
  const icon = window.KAKA_ICONS || (() => "");
  const linkBtn = (className, kind, text, href) => {
    const a = link(className, null, href);
    a.innerHTML = icon(kind);
    a.appendChild(mk("span", null, text));
    return a;
  };
  const links = mk("div", "kc-links");
  if (card.classrooUrl) links.appendChild(linkBtn("kc-btn kc-btn--shop", "classroo", "我的 Classroo 店", card.classrooUrl));
  if (card.igHandle) links.appendChild(linkBtn("kc-btn", "instagram", "IG @" + card.igHandle, "https://www.instagram.com/" + encodeURIComponent(card.igHandle)));
  (card.links || []).forEach((l) => {
    const isIgDup = card.igHandle && l.kind === "instagram" && l.url.toLowerCase().includes(card.igHandle.toLowerCase());
    if (!isIgDup) links.appendChild(linkBtn("kc-btn", l.kind, l.label || l.name, l.url));
  });
  if (card.quickkyUrl) links.appendChild(linkBtn("kc-btn kc-btn--ghost", "portaly", "看我的 Quickky", card.quickkyUrl));
  if (links.children.length) box.appendChild(links);

  // 作品
  if (card.works && card.works.length) {
    box.appendChild(mk("p", "kc-sec-h", "作品"));
    const grid = mk("div", "kc-works");
    card.works.forEach((w) => {
      const item = w.url ? link("kc-work", null, w.url) : mk("div", "kc-work");
      const img = mk("img");
      img.src = w.image;
      img.alt = w.title;
      img.loading = "lazy";
      item.append(img, mk("span", "kc-work-title", w.title));
      grid.appendChild(item);
    });
    box.appendChild(grid);
  }

  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(pageUrl);
    qr.make();
    const qrBox = mk("div", "kc-qr");
    qrBox.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    const qrWrap = mk("div", "kc-qr-wrap");
    qrWrap.append(qrBox, mk("p", "kc-qr-note", "現場掃這個，就加到我了"));
    box.appendChild(qrWrap);
  }

  const share = mk("button", "kc-share", "複製我的名片網址");
  share.type = "button";
  share.addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({ title: card.nickname + "｜揪咖名片", url: pageUrl });
      else {
        await navigator.clipboard.writeText(pageUrl);
        share.textContent = "複製好了 ✓";
      }
    } catch (err) {}
  });
  box.appendChild(share);
  root.appendChild(box);

  const cta = mk("section", "kc-cta");
  cta.appendChild(mk("p", "kc-cta-h", "我也要一張揪咖名片"));
  cta.appendChild(mk("p", "kc-cta-sub", "報名揪可樂小聚就有，還能免費看沙龍的課。"));
  const go = mk("a", "btn btn-primary", "成為揪咖 →");
  go.href = "/me#card";
  cta.appendChild(go);
  root.appendChild(cta);
})();
