// 後台寫文章編輯器裡不碰畫面的部分：插入文字、上傳佔位字、找第一張圖、算縮圖尺寸、草稿比對。
// 瀏覽器（admin-post-editor.js）與測試（node）共用同一份。
const PostEditorCore = (() => {
  const FIELDS = ["title", "slug", "category", "cover", "excerpt", "md", "giftTitle", "giftMd"];
  const DRAFT_PREFIX = "wemeet_post_draft:";

  /** 在游標處插入一整行（前後自動補換行），回新的文字與游標位置。 */
  const insertBlock = (text, start, end, block) => {
    const before = text.slice(0, start);
    const after = text.slice(end);
    const head = before + (before && !before.endsWith("\n") ? "\n" : "") + block + "\n";
    return { text: head + after, cursor: head.length };
  };

  /** 上傳中先放的那一行。網址是空的，所以不會被當成圖畫出來。 */
  const placeholder = (id) => `![上傳中 ${id}]()`;

  /** 上傳結束：有網址就把佔位字換成圖，沒有（失敗）就把那一行拿掉。佔位字被刪掉的話，圖接在最後。 */
  const resolvePlaceholder = (text, id, url) => {
    const mark = placeholder(id);
    const at = text.indexOf(mark);
    const image = url ? `![](${url})` : "";
    if (at === -1) return image ? text + (text && !text.endsWith("\n") ? "\n" : "") + image + "\n" : text;
    if (image) return text.slice(0, at) + image + text.slice(at + mark.length);
    const rest = text.slice(at + mark.length);
    return text.slice(0, at) + (rest.startsWith("\n") ? rest.slice(1) : rest);
  };

  /** 把沒傳完就被留下來的佔位字清掉（接回草稿時用）。 */
  const stripPlaceholders = (text) => String(text || "").replace(/^!\[上傳中 [a-z0-9]{4}\]\(\)\r?\n?/gm, "");

  /** 內文裡第一張圖的網址，沒有回空字串。 */
  const firstImage = (md) => {
    const m = String(md || "").match(/!\[[^\]]*\]\(((?:https?:|\/(?!\/))[^)\s]+)(?: =\d{2,4})?\)/);
    return m ? m[1] : "";
  };

  /** 太寬就等比例縮到 max，不放大。 */
  const fitWidth = (width, height, max) =>
    width <= max ? { width, height } : { width: max, height: Math.max(1, Math.round((height * max) / width)) };

  const draftKey = (postId) => DRAFT_PREFIX + (postId || "new");

  const norm = (v) => String(v == null ? "" : v);

  /** 草稿跟已存的文章有沒有不一樣（一樣就不用問要不要接回來）。 */
  const draftDiffers = (draft, post) => !!draft && FIELDS.some((k) => norm(draft[k]) !== norm((post || {})[k]));

  const isBlank = (fields) => !fields || FIELDS.every((k) => !norm(fields[k]).trim());

  return { FIELDS, insertBlock, placeholder, resolvePlaceholder, stripPlaceholders, firstImage, fitWidth, draftKey, draftDiffers, isBlank };
})();

if (typeof module !== "undefined") module.exports = PostEditorCore;
