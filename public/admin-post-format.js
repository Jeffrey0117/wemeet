// 後台寫文章：在內文框選取文字，旁邊浮出一排按鈕（引用、粗體、標題、小標、列表、連結），按一下就套上 markdown。
// 怎麼改文字在 post-editor-core.js（formatLines / formatInline / formatLink），這裡只管按鈕出現在哪、把結果寫回去。
(() => {
  const core = PostEditorCore;
  const body = $("po-md");
  const bar = $("po-format");
  const ACTIONS = {
    quote: (t, s, e) => core.formatLines(t, s, e, "> "),
    bold: (t, s, e) => core.formatInline(t, s, e, "**"),
    h2: (t, s, e) => core.formatLines(t, s, e, "## "),
    h3: (t, s, e) => core.formatLines(t, s, e, "### "),
    list: (t, s, e) => core.formatLines(t, s, e, "- "),
    link: (t, s, e) => core.formatLink(t, s, e),
  };
  const KEYS = { b: "bold", k: "link" };
  const MIRRORED = ["boxSizing", "width", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "tabSize"];

  /** 內文框裡第 index 個字在框內的位置。textarea 自己不給，所以用一個長得一樣的隱形 div 量。 */
  const pointOf = (index) => {
    const style = getComputedStyle(body);
    const mirror = document.createElement("div");
    MIRRORED.forEach((p) => { mirror.style[p] = style[p]; });
    Object.assign(mirror.style, { position: "absolute", top: "0", left: "-9999px", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word" });
    mirror.textContent = body.value.slice(0, index);
    const mark = document.createElement("span");
    mark.textContent = body.value.slice(index, index + 1) || ".";
    mirror.appendChild(mark);
    document.body.appendChild(mirror);
    const point = { top: mark.offsetTop, left: mark.offsetLeft };
    mirror.remove();
    return point;
  };

  const hide = () => { bar.hidden = true; };
  const place = () => {
    const [start, end] = [body.selectionStart, body.selectionEnd];
    if (body.hidden || document.activeElement !== body || start === end) return hide();
    bar.hidden = false;
    const box = body.getBoundingClientRect();
    const from = pointOf(start);
    const to = pointOf(end);
    const sameLine = from.top === to.top;
    const middle = sameLine ? (from.left + to.left) / 2 : box.width / 2;
    const left = Math.min(Math.max(middle - bar.offsetWidth / 2, 0), Math.max(0, box.width - bar.offsetWidth));
    // 放在選取的第一行上面；那一行已經捲出畫面（選了很長一段）就貼在畫面上緣
    const top = Math.max(box.top + from.top - bar.offsetHeight - 8, 56);
    bar.style.left = box.left + window.scrollX + left + "px";
    bar.style.top = top + window.scrollY + "px";
  };

  /** 只把真的有變的那一小段換掉，用瀏覽器自己的「輸入」動作，Ctrl+Z 才退得回去。 */
  const write = (result) => {
    const span = core.changedSpan(body.value, result.text);
    body.focus();
    body.setSelectionRange(span.from, span.to);
    const done = span.from === span.to && !span.insert ? true : document.execCommand(span.insert ? "insertText" : "delete", false, span.insert);
    if (!done) {
      body.setRangeText(span.insert, span.from, span.to, "end");
      body.dispatchEvent(new Event("input", { bubbles: true }));
    }
    body.setSelectionRange(result.start, result.end);
    place();
  };
  const run = (name) => write(ACTIONS[name](body.value, body.selectionStart, body.selectionEnd));

  // 按鈕用 mousedown 擋掉預設動作，內文框才不會失去選取
  bar.addEventListener("mousedown", (e) => e.preventDefault());
  bar.addEventListener("click", (e) => {
    const button = e.target.closest("[data-format]");
    if (button) run(button.dataset.format);
  });
  body.addEventListener("keydown", (e) => {
    const name = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && KEYS[e.key.toLowerCase()];
    if (!name) return;
    e.preventDefault();
    run(name);
  });

  ["select", "keyup", "focus"].forEach((name) => body.addEventListener(name, place));
  document.addEventListener("mouseup", () => setTimeout(place)); // 等瀏覽器把選取範圍更新完
  body.addEventListener("blur", hide);
  body.addEventListener("input", place);
  window.addEventListener("scroll", () => { if (!bar.hidden) place(); }, { passive: true });
  window.addEventListener("resize", hide);
})();
