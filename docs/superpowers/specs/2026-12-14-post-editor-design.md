# 後台寫文章編輯器：貼圖、版面、自動草稿、預覽

2026-12-14。範圍只有後台「文章」分頁的編輯器，不動官網其他地方。

## 已定案

- 保留 markdown（現有文章、`[[筆記]]`、`[文字](#筆記)` 都是 markdown）。
- 圖片存本機 `data/uploads`（跟報名照片、現場照片牆同一個資料夾），檔名 `bi_<20 hex>.<副檔名>`，網址 `/blog-img/<檔名>`。
- 圖片在瀏覽器先壓：最寬 1600px、轉 WebP；GIF 原樣。壓完超過 5MB 才擋。
- 自動草稿存瀏覽器（localStorage），不動伺服器上的文章資料。
- 外觀灰階，只有「發佈」有顏色，不用 emoji。

## 伺服器

`src/post-images.js`（`createPostImages(deps)` 回一個 route 函式，接法同 `src/live-photos.js`）

- `POST /api/admin/post-image`：要後台密碼。body 是圖檔本身（不是 JSON）。
  看檔頭認 JPG / PNG / WebP / GIF，其他回 400；超過 5MB 回 413。回 `{ ok, url }`。
- `GET /blog-img/bi_*.{jpg,png,webp,gif}`：公開、長快取（檔名是亂數，內容不會變）。

`public/md.js`：圖片語法多收站內路徑 `![說明](/blog-img/x.webp)`，原本只收 `http(s)`。

文章裡單獨一行的 YouTube 連結（watch、youtu.be、shorts、live）直接畫成內嵌播放器，帶 `t=` 的話從那個時間開始；句子裡的連結不動。

## 編輯器

- 版面：左邊標題＋內文（內文框隨內容長高），右邊存檔按鈕、分類、slug、摘要、封面；會員贈品兩欄收在可展開的區塊裡。820px 以下疊成一欄。
- 內文框：Ctrl+V 貼圖、拖圖進來、或按「插入圖片」選檔。游標處先放 `![上傳中 xxxx]()`，傳完換成 `![](網址)`；失敗就拿掉佔位字並顯示原因。
- 封面：貼圖、拖圖、選檔，或按「用內文第一張圖」。
- 自動草稿：停止打字 1.5 秒後存在瀏覽器，一篇一份（新文章一份）。打開一篇時如果瀏覽器有內容不同的草稿，問要接回還是丟掉。存檔或發佈成功後清掉那一份。
- 預覽：按一下把內文框換成文章實際的樣子（iframe 套官網的 `style.css` 與 `md.js`），再按回到編輯。

## 檔案

- `public/post-editor-core.js`：不碰畫面的邏輯（插入文字、佔位字、找第一張圖、算縮圖尺寸、草稿比對），node 與瀏覽器共用，有測試。
- `public/admin-posts.js`：原本寫在 `admin.html` 裡的文章清單與存檔，搬出來。
- `public/admin-post-editor.js`、`public/admin-post-editor.css`：貼圖、封面、長高、草稿、預覽。

## 不做

- 沒用到的圖不自動清（量小，之後真的佔空間再說）。
- 不做所見即所得、不做圖庫管理。
