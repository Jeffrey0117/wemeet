// 揪咖中心：名片上的連結、作品、我提供/我在找、Classroo 店（跟著「儲存」一起送出）
window.kakaCardEditor = (() => {
  const $ = (id) => document.getElementById(id);
  const mk = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  let links = [];
  let works = [];

  const input = (value, placeholder, onInput, maxLength) => {
    const el = mk("input");
    el.type = "text";
    el.value = value || "";
    el.placeholder = placeholder;
    el.maxLength = maxLength;
    el.addEventListener("input", () => onInput(el.value));
    return el;
  };
  const removeBtn = (onClick) => {
    const b = mk("button", "kc-ed-remove", "刪除");
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };

  const renderLinks = () => {
    const box = $("kc-links-ed");
    box.textContent = "";
    links.forEach((l, i) => {
      const row = mk("div", "kc-ed-row");
      row.append(
        input(l.url, "貼網址：IG、Threads、YouTube、作品集…", (v) => { links[i] = { ...links[i], url: v }; }, 300),
        input(l.label, "按鈕文字（選填）", (v) => { links[i] = { ...links[i], label: v }; }, 30),
        removeBtn(() => { links = links.filter((_, j) => j !== i); renderLinks(); })
      );
      box.appendChild(row);
    });
    $("kc-link-add").hidden = links.length >= 12;
  };

  const renderWorks = () => {
    const box = $("kc-works-ed");
    box.textContent = "";
    works.forEach((w, i) => {
      const row = mk("div", "kc-ed-work");
      const img = mk("img");
      img.src = w.image;
      img.alt = "";
      const fields = mk("div", "kc-ed-work-fields");
      fields.append(
        input(w.title, "作品名稱（必填）", (v) => { works[i] = { ...works[i], title: v }; }, 40),
        input(w.url, "作品網址（選填）", (v) => { works[i] = { ...works[i], url: v }; }, 300)
      );
      row.append(img, fields, removeBtn(() => { works = works.filter((_, j) => j !== i); renderWorks(); }));
      box.appendChild(row);
    });
    $("kc-work-add").hidden = works.length >= 9;
  };

  // 傳之前先縮到最長邊 1200px、轉 jpg，手機原圖也能傳
  const shrink = (file) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(img.src);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => reject(new Error("讀不到這張圖"));
      img.src = URL.createObjectURL(file);
    });

  const wire = () => {
    $("kc-link-add").addEventListener("click", () => {
      links = [...links, { url: "", label: "" }];
      renderLinks();
    });
    $("kc-work-add").addEventListener("click", () => $("kc-work-file").click());
    $("kc-work-file").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const msg = $("kc-work-msg");
      msg.textContent = "上傳中⋯";
      try {
        const data = await shrink(file);
        const res = await fetch("/api/me/work-image", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...lmuAuthHeaders() },
          body: JSON.stringify({ data }),
        });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error || "上傳失敗");
        works = [...works, { image: out.image, title: "", url: "" }];
        renderWorks();
        msg.textContent = "傳好了，填個作品名稱，再按儲存";
      } catch (err) {
        msg.textContent = err.message || "上傳失敗，再試一次";
      }
    });
  };
  wire();

  return {
    fill(member) {
      links = (member.links || []).map((l) => ({ url: l.url, label: l.label || "" }));
      works = (member.works || []).map((w) => ({ image: w.image, title: w.title, url: w.url || "" }));
      $("m-offer").value = member.offer || "";
      $("m-seek").value = member.seek || "";
      $("m-classroo").value = member.classrooUrl || "";
      $("m-line").value = member.lineId || "";
      renderLinks();
      renderWorks();
    },
    collect() {
      return {
        links: links.filter((l) => l.url.trim()),
        works: works.filter((w) => w.image && w.title.trim()),
        offer: $("m-offer").value.trim(),
        seek: $("m-seek").value.trim(),
        classrooUrl: $("m-classroo").value.trim(),
        lineId: $("m-line").value.trim(),
      };
    },
  };
})();
