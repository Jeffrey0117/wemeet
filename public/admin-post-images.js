// 後台寫文章：把圖縮小、上傳，回網址。用 admin.html 裡的 token()。
// 伺服器端在 src/post-images.js（POST /api/admin/post-image，body 就是圖檔）。
const PostImages = (() => {
  const MAX_WIDTH = 1600;
  const MAX_BYTES = 5 * 1024 * 1024;
  const QUALITY = 0.85;
  const KEEP_AS_IS = ["image/jpeg", "image/png", "image/webp"];

  const toBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));

  /** 最寬 1600px、轉 WebP（瀏覽器不會轉就用 JPG）。GIF 原樣，不然動畫會不見。 */
  const shrink = async (file) => {
    if (file.type === "image/gif") return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) throw new Error("這張圖打不開，換成 JPG 或 PNG 試試");
    const size = PostEditorCore.fitWidth(bitmap.width, bitmap.height, MAX_WIDTH);
    const resized = size.width !== bitmap.width;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const webp = await toBlob(canvas, "image/webp");
    const out = webp && webp.type === "image/webp" ? webp : await toBlob(canvas, "image/jpeg");
    if (!out) throw new Error("這張圖轉不了，換一張試試");
    // 沒縮尺寸、壓完反而比原檔大（本來就壓得很好的圖）：直接用原檔
    return !resized && KEEP_AS_IS.includes(file.type) && file.size <= out.size ? file : out;
  };

  /** 縮好、傳上去，回站內網址（/blog-img/…）。失敗丟出給人看的原因。 */
  const upload = async (file) => {
    const blob = await shrink(file);
    if (blob.size > MAX_BYTES) throw new Error("這張圖壓完還是超過 5MB，先裁小一點");
    const res = await fetch("/api/admin/post-image", {
      method: "POST",
      headers: { Authorization: "Bearer " + token(), "Content-Type": blob.type || "application/octet-stream" },
      body: blob,
    }).catch(() => null);
    if (!res) throw new Error("連不到伺服器，圖沒傳上去");
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || "圖沒傳上去（" + res.status + "）");
    return data.url;
  };

  /** 貼上或拖進來的東西裡的圖檔。 */
  const imagesIn = (transfer) => [...((transfer && transfer.files) || [])].filter((f) => f.type.startsWith("image/"));
  const carriesFiles = (transfer) => !!transfer && [...transfer.types].includes("Files");

  return { upload, imagesIn, carriesFiles };
})();
