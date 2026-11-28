// 後台「信箱」分頁：看投信、回覆、勾公開、刪除。用 admin.html 裡的 api / $ / setMsg。
(() => {
  let items = [];

  const el = (tag, attrs = {}, text) => {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text != null) node.textContent = text;
    return node;
  };

  const fmt = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const setCount = () => {
    const todo = items.filter((x) => !x.answer).length;
    $("mb-count").textContent = todo ? `(${todo})` : "";
  };

  const save = async (item, answer, published) => {
    const { item: next } = await api("/api/admin/mailbox/" + item.id, { method: "PATCH", body: JSON.stringify({ answer, published }) });
    items = items.map((x) => (x.id === next.id ? next : x));
    if (published && !next.published) setMsg("mb-msg", "要先寫回應才能公開", false);
    else setMsg("mb-msg", next.published ? "已存，首頁看得到了" : "已存（沒公開）", true);
    render();
  };

  const remove = async (item) => {
    if (!confirm("刪掉這篇？刪了就救不回來。")) return;
    await api("/api/admin/mailbox/" + item.id, { method: "DELETE" });
    items = items.filter((x) => x.id !== item.id);
    setMsg("mb-msg", "已刪除", true);
    render();
  };

  const card = (item) => {
    const box = el("div", { style: "border:1.5px solid #f3e7d3;border-radius:12px;padding:0.9rem 1rem;display:grid;gap:0.5rem" });
    box.appendChild(el("div", { class: "muted", style: "font-size:0.8rem" }, `${fmt(item.createdAt)}・${item.nick || "匿名"}${item.published ? "・已公開" : ""}`));
    const member = [item.memberName, item.memberEmail].filter(Boolean).join(" ");
    box.appendChild(el("div", { class: "muted", style: "font-size:0.78rem" }, `會員：${member || "（舊資料，未記錄）"}・IP ${item.ip || "未記錄"}`));
    if (item.ua) box.lastChild.title = item.ua;
    box.appendChild(el("div", { style: "font-weight:700;white-space:pre-line" }, item.q));
    const ta = el("textarea", { placeholder: "寫回應…", style: "min-height:80px;font-family:inherit" });
    ta.value = item.answer || "";
    const pub = el("input", { type: "checkbox" });
    pub.checked = Boolean(item.published);
    const label = el("label", { style: "display:flex;gap:0.35rem;align-items:center;font-size:0.9rem" });
    label.append(pub, document.createTextNode("公開到首頁"));
    const saveBtn = el("button", {}, "存");
    const delBtn = el("button", { class: "ghost" }, "刪除");
    saveBtn.addEventListener("click", () => save(item, ta.value, pub.checked).catch((e) => setMsg("mb-msg", e.message, false)));
    delBtn.addEventListener("click", () => remove(item).catch((e) => setMsg("mb-msg", e.message, false)));
    const row = el("div", { class: "row" });
    row.append(label, saveBtn, delBtn);
    box.append(ta, row);
    return box;
  };

  const render = () => {
    setCount();
    const f = $("mb-filter").value;
    const shown = items.filter((x) => (f === "todo" ? !x.answer : f === "public" ? x.published : true));
    const list = $("mb-list");
    list.textContent = "";
    if (!shown.length) list.appendChild(el("p", { class: "muted" }, f === "todo" ? "都回完了。" : "沒有。"));
    shown.forEach((x) => list.appendChild(card(x)));
  };

  const load = async () => {
    ({ items } = await api("/api/admin/mailbox"));
    render();
  };

  $("mb-filter").addEventListener("change", render);
  document.querySelector('[data-panel="p-mailbox"]').addEventListener("click", () => load().catch((e) => setMsg("mb-msg", e.message, false)));
  // 登入後先抓一次，讓側欄顯示還沒回的數量
  const tryCount = () => { if (!$("shell").hidden) load().catch(() => {}); };
  $("load-btn").addEventListener("click", () => setTimeout(tryCount, 1200));
  setTimeout(tryCount, 1500);
})();
