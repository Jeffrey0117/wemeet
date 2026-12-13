// 文章用的圖：後台寫文章時貼上或拖進來的圖存在 data/uploads，檔名 bi_*，網址 /blog-img/bi_*。
// 上傳要後台密碼；看圖是公開的（文章本來就公開）。壓縮在瀏覽器做，這裡只認檔頭、擋大小。
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MAX_BYTES = 5 * 1024 * 1024;
const FILE_RE = /^\/blog-img\/(bi_[a-f0-9]{20}\.(?:jpg|png|webp|gif))$/;

const startsWith = (buf, bytes, at = 0) => buf.length >= at + bytes.length && bytes.every((b, i) => buf[at + i] === b);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

/** 看檔頭認圖：回副檔名，不是圖回 null。SVG 不收（裡面能放程式）。 */
const imageKind = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8)) return "webp";
  if (startsWith(buf, ascii("GIF87a")) || startsWith(buf, ascii("GIF89a"))) return "gif";
  return null;
};

/**
 * @param {{ uploadsDir: string, sendJson: Function, sendFile: Function, requireAdmin: Function }} deps
 * @returns {(req: any, res: any, pathname: string) => boolean} 回 true 代表這個請求歸這裡處理
 */
function createPostImages(deps) {
  const readBytes = (req, cb) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      // 超過就不再留在記憶體，但把剩下的讀完，才能好好回一個 413（中途斷線瀏覽器只會看到連線錯誤）
      if (size <= MAX_BYTES) chunks.push(c);
    });
    req.on("end", () => cb(size > MAX_BYTES ? null : Buffer.concat(chunks)));
    req.on("error", () => {});
  };

  const handleUpload = (req, res) => {
    if (Number(req.headers["content-length"]) > MAX_BYTES) {
      req.resume();
      return deps.sendJson(res, 413, { error: "圖太大了，5MB 以內" });
    }
    readBytes(req, (buf) => {
      if (!buf) return deps.sendJson(res, 413, { error: "圖太大了，5MB 以內" });
      const kind = imageKind(buf);
      if (!kind) return deps.sendJson(res, 400, { error: "只收 JPG、PNG、WebP、GIF" });
      const name = "bi_" + crypto.randomBytes(10).toString("hex") + "." + kind;
      fs.mkdir(deps.uploadsDir, { recursive: true }, (mkErr) => {
        if (mkErr) return deps.sendJson(res, 500, { error: "存檔失敗，再試一次" });
        fs.writeFile(path.join(deps.uploadsDir, name), buf, (err) => {
          if (err) return deps.sendJson(res, 500, { error: "存檔失敗，再試一次" });
          deps.sendJson(res, 200, { ok: true, url: "/blog-img/" + name });
        });
      });
    });
  };

  return function route(req, res, pathname) {
    if (pathname === "/api/admin/post-image") {
      if (!deps.requireAdmin(req, res)) return true;
      if (req.method === "POST") handleUpload(req, res);
      else deps.sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    const m = req.method === "GET" && pathname.match(FILE_RE);
    if (m) {
      deps.sendFile(res, path.join(deps.uploadsDir, m[1]), true);
      return true;
    }
    return false;
  };
}

module.exports = { createPostImages, imageKind, MAX_BYTES };
