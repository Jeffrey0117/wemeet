const test = require("node:test");
const assert = require("node:assert");
const { renderMd } = require("../public/md.js");

test("一個空行分段；同段的換行變 <br>", () => {
  assert.strictEqual(renderMd("一\n二\n\n三"), "<p>一<br>二</p><p>三</p>");
});

test("連續兩個以上空行＝多留一段呼吸的空白，只放一個", () => {
  assert.strictEqual(renderMd("一\n\n\n強\n\n\n\n二"), '<p>一</p><div class="po-gap"></div><p>強</p><div class="po-gap"></div><p>二</p>');
});

test("[[我要下載]] 一行＝打開筆記彈窗的按鈕", () => {
  assert.strictEqual(
    renderMd("想學嗎？\n\n[[我要下載]]"),
    '<p>想學嗎？</p><p class="po-cta"><button type="button" class="btn btn-primary" data-gift-open>我要下載</button></p>'
  );
});

test("開頭、結尾的空行不留空白", () => {
  assert.strictEqual(renderMd("\n\n\n一\n\n\n"), "<p>一</p>");
});
