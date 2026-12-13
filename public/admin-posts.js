// 後台「文章」分頁：文章清單、把一篇放進編輯器、存檔與發佈。用 admin.html 裡的 api / $ / setMsg。
// 貼圖、封面、自動草稿、預覽在 admin-post-editor.js；兩邊靠 #pe 上的事件與 window.AdminPosts 溝通：
//   pe:leaving（編輯器內容要被換掉之前，detail.discard＝不要留草稿）、pe:filled（換好了，detail.post）、pe:saved（存檔成功）
const AdminPosts = (() => {
  const INPUTS = {
    title: "po-title",
    slug: "po-slug",
    category: "po-category",
    cover: "po-cover",
    excerpt: "po-excerpt",
    md: "po-md",
    giftTitle: "po-gift-title",
    giftMd: "po-gift-md",
  };
  let posts = [];
  let loaded = false;
  let editingId = "";
  let fillCount = 0; // 編輯器每換一次內容就加一：存檔或上傳回來時用它判斷「還是不是同一篇」
  let saving = false;
  const MD_MAX = 60000; // 跟 server.js 存檔時的上限一致
  let saveBlocker = () => "";

  const emit = (name, detail = {}) => $("pe").dispatchEvent(new CustomEvent(name, { detail }));
  const slugify = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  const readFields = () => Object.fromEntries(Object.entries(INPUTS).map(([key, id]) => [key, $(id).value]));
  const writeFields = (fields) => Object.entries(INPUTS).forEach(([key, id]) => { $(id).value = (fields && fields[key]) || ""; });
  const currentPost = () => posts.find((x) => x.id === editingId) || null;

  /** discard：現在編輯器裡沒存的內容不要了（不留在這台電腦的草稿裡）。 */
  const fill = (post, discard) => {
    emit("pe:leaving", { discard: !!discard });
    fillCount += 1;
    editingId = post ? post.id : "";
    $("po-editor-title").textContent = post ? "編輯：" + post.title : "寫新文章";
    writeFields(post);
    setMsg("po-msg", "", true);
    emit("pe:filled", { post });
  };

  const button = (label, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pe-btn";
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  };

  const remove = async (p) => {
    if (!confirm(`刪除「${p.title}」？不可復原。`)) return;
    try {
      await api("/api/admin/posts/" + p.id, { method: "DELETE" });
      if (p.id === editingId) fill(null, true);
      localStorage.removeItem(PostEditorCore.draftKey(p.id));
      await load();
    } catch (err) {
      alert(err.message);
    }
  };

  const togglePublish = async (p) => {
    try {
      await api("/api/admin/posts", { method: "PUT", body: JSON.stringify({ post: { ...p, published: !p.published } }) });
      await load();
    } catch (err) {
      alert(err.message);
    }
  };

  const listRow = (p) => {
    const row = document.createElement("div");
    row.className = "pe-list-row";
    const info = document.createElement("div");
    info.className = "pe-list-info";
    const title = document.createElement("b");
    title.textContent = p.title;
    const meta = document.createElement("div");
    meta.className = "pe-list-meta";
    meta.textContent = `/blog/${p.slug}　${(p.createdAt || "").slice(0, 10)}　${p.published ? "已發佈" : "草稿"}`;
    info.append(title, meta);
    row.append(info, button("編輯", () => { fill(p); window.scrollTo({ top: 0, behavior: "smooth" }); }), button(p.published ? "下架" : "發佈", () => togglePublish(p)));
    if (p.published) {
      const a = document.createElement("a");
      a.href = "/blog/" + p.slug;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "開啟";
      row.append(a);
    }
    row.append(button("刪除", () => remove(p)));
    return row;
  };

  const renderList = () => {
    const box = $("post-list");
    box.innerHTML = "";
    if (!posts.length) {
      box.innerHTML = '<p class="muted">還沒有文章，上面寫第一篇。</p>';
      return;
    }
    [...posts].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).forEach((p) => box.appendChild(listRow(p)));
  };

  async function load() {
    const data = await api("/api/admin/posts");
    posts = data.posts || [];
    loaded = true;
    renderList();
  }

  /** published：true 發佈、false 存成草稿、null 維持原本的狀態（Ctrl+S 用）。 */
  const save = async (published) => {
    if (saving) return;
    const blocked = saveBlocker();
    if (blocked) { setMsg("po-msg", blocked, false); return; }
    const f = readFields();
    if (f.md.length > MD_MAX) { setMsg("po-msg", `內文太長（${f.md.length} 字，上限 ${MD_MAX}），超過的部分存不進去`, false); return; }
    const startedAt = fillCount;
    const title = f.title.trim();
    if (!title) { setMsg("po-msg", "標題要填", false); return; }
    const existing = currentPost();
    const post = {
      id: editingId,
      title,
      slug: f.slug.trim() || slugify(title) || "post-" + Date.now().toString(36),
      category: f.category.trim(),
      cover: f.cover.trim(),
      excerpt: f.excerpt.replace(/\s*\n\s*/g, " ").trim(),
      md: f.md,
      giftTitle: f.giftTitle.trim(),
      giftMd: f.giftMd,
      published: published == null ? !!(existing && existing.published) : published,
    };
    saving = true;
    try {
      const data = await api("/api/admin/posts", { method: "PUT", body: JSON.stringify({ post }) });
      await load();
      // 等回應的時候已經換去看別篇了：那一篇存好了，但畫面上是別篇，不要動編輯器
      if (startedAt !== fillCount) return;
      const previousId = editingId;
      editingId = data.post.id;
      if (!$("po-slug").value.trim()) $("po-slug").value = data.post.slug;
      $("po-editor-title").textContent = "編輯：" + data.post.title;
      setMsg("po-msg", post.published ? "已發佈　/blog/" + data.post.slug : "草稿已存", true);
      emit("pe:saved", { post: data.post, previousId, sent: f });
    } catch (err) {
      if (startedAt === fillCount) setMsg("po-msg", err.message, false);
    } finally {
      saving = false;
    }
  };

  // 正在改舊文章：離開去寫新的，沒存的修改留在這台電腦，下次打開那篇會接回來。
  // 正在寫新文章：真的清空（先問一次）。
  const startNew = () => {
    if (editingId) return fill(null, false);
    if (!PostEditorCore.isBlank(readFields()) && !confirm("清空目前寫的內容？")) return;
    fill(null, true);
  };

  $("po-save-draft").addEventListener("click", () => save(false));
  $("po-publish").addEventListener("click", () => save(true));
  $("po-new").addEventListener("click", startNew);
  document.querySelector('[data-panel="p-blog"]').addEventListener("click", () => {
    if (!loaded) load().catch((e) => setMsg("po-msg", e.message, false));
  });

  return {
    readFields,
    writeFields,
    currentPost,
    currentId: () => editingId,
    /** 編輯器換過幾次內容；上傳前後比一下，不一樣就代表已經不是同一篇。 */
    fillCount: () => fillCount,
    save,
    /** 編輯器用：回一段字就擋下存檔（例如圖還在上傳）。 */
    setSaveBlocker: (fn) => { saveBlocker = fn; },
  };
})();
