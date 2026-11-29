// 文章裡的 [[作品]]：做成「品牌贊助」那種 logo 牆，只秀 logo＋大寫英文名，不放說明。
// 要換哪幾個作品，改下面這份清單（logo 放 public/brands/）。
(() => {
  const slot = document.querySelector("[data-apps]");
  if (!slot) return;
  const BRANDS = [
    { name: "SpeakSlow", logo: "/brands/speakslow.webp" },
    { name: "ClaudeBot", logo: "/brands/claudebot.webp" },
    { name: "PyClick", logo: "/brands/pyclick.webp" },
    { name: "ClipCraft", logo: "/brands/clipcraft.svg" },
    { name: "SimPPT", logo: "/brands/simppt.svg" },
    { name: "Note2", logo: "/brands/note2.png" },
    { name: "Pipeer", logo: "/brands/pipeer.png?v=2" },
  ];

  const wall = document.createElement("div");
  wall.className = "po-brands";
  BRANDS.forEach((b) => {
    const item = document.createElement("div");
    item.className = "po-brand";
    const img = document.createElement("img");
    img.src = b.logo;
    img.alt = b.name;
    img.loading = "lazy";
    const name = document.createElement("span");
    name.textContent = b.name.toUpperCase();
    item.append(img, name);
    wall.appendChild(item);
  });
  slot.appendChild(wall);
  slot.hidden = false;
})();
