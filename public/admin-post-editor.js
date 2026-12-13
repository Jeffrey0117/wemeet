// 後台寫文章的編輯器：內文貼圖／拖圖、封面、內文框長高、自動草稿（存這台電腦）、預覽。
// 文章清單與存檔在 admin-posts.js，上傳在 admin-post-images.js，純邏輯在 post-editor-core.js。
(() => {
  const core = PostEditorCore;
  const DRAFT_DELAY_MS = 1500;
  const pe = $("pe");
  const body = $("po-md");
  let uploading = 0;
  let draftTimer = 0;

  const clock = (ms) => {
    const d = new Date(ms);
    const two = (n) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
  };
  const setStatus = (text) => { $("po-status").textContent = text; };

  /* ---------- 內文框隨內容長高 ---------- */
  const grow = () => {
    if (body.hidden || !body.offsetParent) return;
    const y = window.scrollY;
    body.style.height = "auto";
    body.style.height = body.scrollHeight + 2 + "px";
    window.scrollTo(0, y);
  };

  /* ---------- 自動草稿（localStorage，一篇一份） ---------- */
  const readDraft = (id) => {
    try {
      const saved = JSON.parse(localStorage.getItem(core.draftKey(id)) || "null");
      return saved && saved.fields ? saved : null;
    } catch {
      return null;
    }
  };
  const dropDraft = (id) => localStorage.removeItem(core.draftKey(id));
  const hideDraftBar = () => { $("po-draft-bar").hidden = true; };

  const saveDraftNow = () => {
    clearTimeout(draftTimer);
    draftTimer = 0;
    const id = AdminPosts.currentId();
    const fields = AdminPosts.readFields();
    const saved = AdminPosts.currentPost();
    const nothingNew = saved ? !core.draftDiffers(fields, saved) : core.isBlank(fields);
    if (nothingNew) {
      dropDraft(id);
      setStatus("");
      return;
    }
    try {
      const at = Date.now();
      localStorage.setItem(core.draftKey(id), JSON.stringify({ fields, at }));
      setStatus("已自動存在這台電腦 " + clock(at));
    } catch {
      setStatus("這台電腦存不下草稿了，記得按存草稿");
    }
  };
  /** 內容有變：晚一點自動存。打字、插圖、換封面都走這裡。 */
  const touched = () => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, DRAFT_DELAY_MS);
  };

  /** 打開一篇（或新文章）時，這台電腦有沒存到的內容就直接接回來，並給一個「不要了」的按鈕。 */
  const restoreDraft = () => {
    const id = AdminPosts.currentId();
    const saved = AdminPosts.currentPost();
    const draft = readDraft(id);
    const worth = draft && (saved ? core.draftDiffers(draft.fields, saved) : !core.isBlank(draft.fields));
    hideDraftBar();
    if (!worth) {
      if (draft) dropDraft(id);
      return;
    }
    AdminPosts.writeFields({ ...draft.fields, md: core.stripPlaceholders(draft.fields.md) });
    $("po-draft-text").textContent = `已接回 ${clock(draft.at)} 在這台電腦上還沒存的內容。`;
    $("po-draft-drop").textContent = saved ? "不要，回到已存的版本" : "不要，清空";
    $("po-draft-bar").hidden = false;
  };

  const syncView = () => {
    refreshCover();
    $("po-gift").open = !!($("po-gift-title").value || $("po-gift-md").value);
    if (!$("po-preview").hidden) renderPreview();
    requestAnimationFrame(grow);
  };

  $("po-draft-drop").addEventListener("click", () => {
    dropDraft(AdminPosts.currentId());
    AdminPosts.writeFields(AdminPosts.currentPost());
    hideDraftBar();
    setStatus("");
    syncView();
  });
  $("po-draft-keep").addEventListener("click", hideDraftBar);

  pe.addEventListener("pe:leaving", (e) => {
    if (e.detail.discard) {
      clearTimeout(draftTimer);
      draftTimer = 0;
      dropDraft(AdminPosts.currentId());
    } else if (draftTimer) saveDraftNow();
  });
  pe.addEventListener("pe:filled", () => {
    setStatus("");
    restoreDraft();
    syncView();
  });
  pe.addEventListener("pe:saved", (e) => {
    clearTimeout(draftTimer);
    draftTimer = 0;
    if (e.detail.previousId !== e.detail.post.id) dropDraft(e.detail.previousId);
    hideDraftBar();
    // 等存檔回應的那一兩秒又多打了字：那些還沒存，草稿要留著
    const now = AdminPosts.readFields();
    if (core.draftDiffers({ ...now, slug: e.detail.sent.slug }, e.detail.sent)) return saveDraftNow();
    dropDraft(e.detail.post.id);
    setStatus("");
  });
  pe.addEventListener("input", (e) => {
    if (e.target === body) grow();
    if (e.target.id === "po-cover") refreshCover();
    touched();
  });
  window.addEventListener("pagehide", () => { if (draftTimer) saveDraftNow(); });
  window.addEventListener("resize", grow);
  document.querySelector('[data-panel="p-blog"]').addEventListener("click", () => requestAnimationFrame(grow));

  /* ---------- 內文貼圖 ---------- */
  const setBody = (text, cursor) => {
    body.value = text;
    body.setSelectionRange(cursor, cursor);
    grow();
    touched();
  };

  /** 佔位字換成圖（或失敗時拿掉），游標留在原本的位置。 */
  const settle = (id, url) => {
    const before = body.value;
    const after = core.resolvePlaceholder(before, id, url);
    const at = before.indexOf(core.placeholder(id));
    const shift = (pos) => (at !== -1 && pos > at ? Math.max(at, pos + after.length - before.length) : pos);
    const [start, end] = [shift(body.selectionStart), shift(body.selectionEnd)];
    body.value = after;
    body.setSelectionRange(start, end);
    grow();
    touched();
  };

  const uploadingChanged = (delta) => {
    uploading += delta;
    setStatus(uploading ? `圖片上傳中（剩 ${uploading} 張）` : "");
  };

  const addBodyImages = async (files) => {
    if (!files.length) return;
    setMsg("po-msg", "", true);
    // 先把每張的位置佔好（照順序），再一張一張傳
    const startedAt = AdminPosts.fillCount();
    const jobs = files.map((file) => {
      const id = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
      const next = core.insertBlock(body.value, body.selectionStart, body.selectionEnd, core.placeholder(id));
      setBody(next.text, next.cursor);
      return { file, id };
    });
    body.focus();
    uploadingChanged(jobs.length);
    for (const job of jobs) {
      const result = await PostImages.upload(job.file).then((url) => ({ url }), (err) => ({ err }));
      uploadingChanged(-1);
      // 傳的時候已經換去別篇了：這張圖不屬於現在畫面上這篇，不要插進去
      if (AdminPosts.fillCount() !== startedAt) continue;
      settle(job.id, result.url || "");
      if (result.err) setMsg("po-msg", result.err.message, false);
    }
  };

  body.addEventListener("paste", (e) => {
    const images = PostImages.imagesIn(e.clipboardData);
    // 從試算表之類的地方複製，剪貼簿會同時有文字和一張截圖：那種情況照平常貼文字
    if (!images.length || e.clipboardData.getData("text/plain")) return;
    e.preventDefault();
    addBodyImages(images);
  });

  const wireDrop = (zone, onImages) => {
    const over = (on) => zone.classList.toggle("pe-over", on);
    zone.addEventListener("dragover", (e) => {
      if (!PostImages.carriesFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      over(true);
    });
    zone.addEventListener("dragleave", () => over(false));
    zone.addEventListener("drop", (e) => {
      if (!PostImages.carriesFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      over(false);
      onImages(PostImages.imagesIn(e.dataTransfer));
    });
  };
  wireDrop(body, addBodyImages);
  // 圖沒丟準（丟在編輯器其他地方）：不要讓瀏覽器整頁跳去開那張圖
  ["dragover", "drop"].forEach((name) => pe.addEventListener(name, (e) => { if (PostImages.carriesFiles(e.dataTransfer)) e.preventDefault(); }));

  const wirePicker = (buttonId, inputId, onImages) => {
    $(buttonId).addEventListener("click", () => $(inputId).click());
    $(inputId).addEventListener("change", (e) => {
      const files = [...e.target.files];
      e.target.value = "";
      onImages(files);
    });
  };
  wirePicker("po-img-pick", "po-img-file", addBodyImages);

  /* ---------- 封面 ---------- */
  function refreshCover() {
    const url = $("po-cover").value.trim();
    const img = $("po-cover-img");
    img.hidden = !url;
    $("po-cover-empty").hidden = !!url;
    $("po-cover-empty").textContent = "把圖貼上或拖到這裡，或按一下選檔";
    if (url && img.getAttribute("src") !== url) img.src = url;
    if (!url) img.removeAttribute("src");
  }
  const setCover = (url) => {
    $("po-cover").value = url;
    refreshCover();
    touched();
  };
  $("po-cover-img").addEventListener("error", () => {
    $("po-cover-img").hidden = true;
    $("po-cover-empty").hidden = false;
    $("po-cover-empty").textContent = "這個網址的圖讀不到";
  });

  const addCoverImage = async ([file]) => {
    if (!file) return;
    setMsg("po-msg", "", true);
    const startedAt = AdminPosts.fillCount();
    uploadingChanged(1);
    const result = await PostImages.upload(file).then((url) => ({ url }), (err) => ({ err }));
    uploadingChanged(-1);
    if (AdminPosts.fillCount() !== startedAt) return;
    if (result.url) setCover(result.url);
    else setMsg("po-msg", result.err.message, false);
  };
  wireDrop($("po-cover-drop"), addCoverImage);
  wirePicker("po-cover-drop", "po-cover-file", addCoverImage);
  $("po-cover-drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("po-cover-file").click(); } });
  [$("po-cover-drop"), $("po-cover")].forEach((node) =>
    node.addEventListener("paste", (e) => {
      const images = PostImages.imagesIn(e.clipboardData);
      if (!images.length) return;
      e.preventDefault();
      addCoverImage(images);
    })
  );
  $("po-cover-first").addEventListener("click", () => {
    const url = core.firstImage(body.value);
    if (url) setCover(url);
    else setMsg("po-msg", "內文裡還沒有圖", false);
  });
  $("po-cover-clear").addEventListener("click", () => setCover(""));

  /* ---------- 預覽：iframe 裡套官網的樣式與 md.js，看到的就是發佈後的樣子 ---------- */
  const PREVIEW_DOC = `<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="UTF-8"><base target="_blank">
<link href="https://fonts.googleapis.com/css2?family=Iansui&family=Noto+Sans+TC:wght@400;500;700;900&family=Noto+Serif+TC:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css?v=${Date.now().toString(36)}">
<style>body{margin:0}.bj-main.po-wrap{margin:0 auto;padding:1.5rem 1.2rem 3rem;max-width:760px}</style></head>
<body class="bl-page"><main class="bj-main po-wrap"><article>
<header class="po-head"><a class="bj-badge" id="k"></a><h1 class="po-title" id="t"></h1></header>
<figure class="po-cover" id="cw" hidden><img id="c" alt=""></figure>
<div class="po-body" id="b"></div></article></main>
<script src="/md.js"></script>
<script>
const g = (id) => document.getElementById(id);
window.showPost = (p) => {
  g("k").textContent = p.category; g("k").hidden = !p.category;
  g("t").textContent = p.title || "（還沒有標題）";
  g("cw").hidden = !p.cover; if (p.cover) g("c").src = p.cover;
  g("b").innerHTML = renderMd(p.md || "");
};
window.parent.postMessage("pe-preview-ready", "*");
</script></body></html>`;

  const frame = $("po-preview");
  let frameReady = false;
  const fitFrame = () => {
    const doc = frame.contentDocument;
    // 量 body 自己的高度（不是 scrollHeight）：scrollHeight 最小等於框現在的高度，看過長文之後就縮不回來
    if (doc && doc.body) frame.style.height = Math.ceil(doc.body.getBoundingClientRect().height) + 2 + "px";
  };
  function renderPreview() {
    if (!frameReady) return;
    const f = AdminPosts.readFields();
    frame.contentWindow.showPost({ title: f.title.trim(), category: f.category.trim(), cover: f.cover.trim(), md: f.md });
    fitFrame();
  }
  window.addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.data !== "pe-preview-ready") return;
    frameReady = true;
    new ResizeObserver(fitFrame).observe(frame.contentDocument.body);
    renderPreview();
  });

  const setPreview = (on) => {
    frame.hidden = !on;
    body.hidden = on;
    $("po-img-pick").disabled = on;
    $("po-preview-btn").textContent = on ? "回到編輯" : "預覽";
    $("po-preview-btn").setAttribute("aria-pressed", String(on));
    if (!on) return grow();
    if (!frame.srcdoc) frame.srcdoc = PREVIEW_DOC;
    else renderPreview();
  };
  $("po-preview-btn").addEventListener("click", () => setPreview(frame.hidden));

  /* ---------- 存檔 ---------- */
  AdminPosts.setSaveBlocker(() => (uploading ? "圖還在上傳，等傳完再存" : ""));
  pe.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      AdminPosts.save(null);
    }
  });

  // 一進後台就把上次沒存的新文章接回來
  restoreDraft();
  syncView();
})();
