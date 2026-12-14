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

  /* ---------- 選取文字後套格式。都回 { text, start, end }：新的全文與套完後該選取的範圍 ---------- */
  const BLOCK_PREFIX = /^(?:>(?: |$)|- |#{1,3} )/;
  const hasPrefix = (line, prefix) => (prefix === "> " ? /^>(?: |$)/.test(line) : line.startsWith(prefix));

  /** 整行的格式（引用 "> "、列表 "- "、標題 "## "、小標 "### "）：選到的每一行都套上；全部都已經是了就取消。 */
  const formatLines = (text, start, end, prefix) => {
    const lastChar = end > start && text[end - 1] === "\n" ? end - 1 : end; // 選取尾巴剛好停在下一行開頭：不算下一行
    const from = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1; // lastIndexOf 拿到 -1 會當成 0，文章第一個字是換行時會算錯
    const nextBreak = text.indexOf("\n", lastChar);
    const to = nextBreak === -1 ? text.length : nextBreak;
    const lines = text.slice(from, to).split("\n");
    const filled = lines.map((l) => !!l.replace(BLOCK_PREFIX, "").trim());
    const first = filled.indexOf(true);
    const last = filled.lastIndexOf(true);
    const allOn = first !== -1 && lines.every((l, i) => !l.trim() || hasPrefix(l, prefix));
    const next = lines.map((l, i) => {
      const bare = l.replace(BLOCK_PREFIX, "");
      if (allOn) return bare;
      if (filled[i]) return prefix + bare;
      // 引用中間的空行補一個 >，整段才會是同一塊引用；頭尾的空行不拉進來
      return prefix === "> " && i > first && i < last ? ">" : "";
    });
    const body = next.join("\n");
    return { text: text.slice(0, from) + body + text.slice(to), start: from, end: from + body.length };
  };

  /** 行內的格式（粗體 "**"）：包住選取的字；已經包著就拿掉。沒選字就放一對，游標在中間。 */
  const formatInline = (text, start, end, mark) => {
    const n = mark.length;
    if (start === end) return { text: text.slice(0, start) + mark + mark + text.slice(end), start: start + n, end: start + n };
    const picked = text.slice(start, end);
    if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
      return { text: text.slice(0, start - n) + picked + text.slice(end + n), start: start - n, end: end - n };
    }
    // 一行一行處理：粗體不能跨行；行首的記號（##、-、>）和前後空白留在星號外面
    const atLineStart = start === 0 || text[start - 1] === "\n";
    const parts = picked.split("\n").map((line, i) => {
      const prefix = i > 0 || atLineStart ? (line.match(BLOCK_PREFIX) || [""])[0] : "";
      const rest = line.slice(prefix.length);
      const lead = rest.match(/^\s*/)[0];
      const core = rest.slice(lead.length).trimEnd();
      return { head: prefix + lead, core, tail: rest.slice(lead.length + core.length) };
    });
    const isOn = (p) => p.core.length >= n * 2 && p.core.startsWith(mark) && p.core.endsWith(mark);
    const filled = parts.filter((p) => p.core);
    const allOn = filled.length > 0 && filled.every(isOn);
    const wrapped = parts
      .map((p) => p.head + (!p.core ? "" : allOn ? p.core.slice(n, -n) : isOn(p) ? p.core : mark + p.core + mark) + p.tail)
      .join("\n");
    return { text: text.slice(0, start) + wrapped + text.slice(end), start, end: start + wrapped.length };
  };

  /** 連結：選的是字就變成 [字]()，游標停在括號裡等貼網址；選的是網址就變成 [](網址)，游標停在中括號裡等打字。 */
  const formatLink = (text, start, end) => {
    const picked = text.slice(start, end);
    const isUrl = /^https?:\/\/\S+$/.test(picked);
    const link = isUrl ? `[](${picked})` : `[${picked}]()`;
    const cursor = start + (isUrl ? 1 : picked.length + 3);
    return { text: text.slice(0, start) + link + text.slice(end), start: cursor, end: cursor };
  };

  /** 新舊兩份文字真正不一樣的那一小段（把 before 的 from~to 換成 insert 就得到 after）。 */
  const changedSpan = (before, after) => {
    const max = Math.min(before.length, after.length);
    let head = 0;
    while (head < max && before[head] === after[head]) head += 1;
    let tail = 0;
    while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
    return { from: head, to: before.length - tail, insert: after.slice(head, after.length - tail) };
  };

  const draftKey = (postId) => DRAFT_PREFIX + (postId || "new");

  const norm = (v) => String(v == null ? "" : v);

  /** 草稿跟已存的文章有沒有不一樣（一樣就不用問要不要接回來）。 */
  const draftDiffers = (draft, post) => !!draft && FIELDS.some((k) => norm(draft[k]) !== norm((post || {})[k]));

  const isBlank = (fields) => !fields || FIELDS.every((k) => !norm(fields[k]).trim());

  return { FIELDS, insertBlock, placeholder, resolvePlaceholder, stripPlaceholders, firstImage, fitWidth, draftKey, draftDiffers, isBlank, formatLines, formatInline, formatLink, changedSpan };
})();

if (typeof module !== "undefined") module.exports = PostEditorCore;
