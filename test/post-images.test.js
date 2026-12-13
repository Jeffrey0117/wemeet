const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { createPostImages, imageKind, MAX_BYTES } = require("../src/post-images");

const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=", "base64");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(8)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16)]);

const setup = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-"));
  const route = createPostImages({
    uploadsDir: dir,
    sendJson: (res, code, body) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body)),
    sendFile: (res, file, longCache) =>
      fs.existsSync(file) ? res.writeHead(200, { "X-Long-Cache": String(!!longCache) }).end(fs.readFileSync(file)) : res.writeHead(404).end(),
    requireAdmin: (req, res) => req.headers.authorization === "Bearer admin" || (res.writeHead(401).end("{}"), false),
  });
  const site = await new Promise((resolve) => {
    const s = http.createServer((req, res) => route(req, res, new URL(req.url, "http://x").pathname) || res.writeHead(404).end()).listen(0, "127.0.0.1", () => resolve(s));
  });
  return { base: `http://127.0.0.1:${site.address().port}`, dir, close: () => site.close() };
};

const upload = (base, body, auth = "Bearer admin") =>
  fetch(base + "/api/admin/post-image", { method: "POST", headers: { Authorization: auth, "Content-Type": "application/octet-stream" }, body });

test("imageKind reads the file header, not the name", () => {
  assert.strictEqual(imageKind(JPEG), "jpg");
  assert.strictEqual(imageKind(PNG), "png");
  assert.strictEqual(imageKind(WEBP), "webp");
  assert.strictEqual(imageKind(GIF), "gif");
  assert.strictEqual(imageKind(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>")), null);
  assert.strictEqual(imageKind(Buffer.from("RIFF....WAVEfmt ")), null);
  assert.strictEqual(imageKind(Buffer.alloc(0)), null);
});

test("upload needs the admin token", async () => {
  const { base, dir, close } = await setup();
  const r = await upload(base, JPEG, "Bearer nope");
  assert.strictEqual(r.status, 401);
  assert.deepStrictEqual(fs.readdirSync(dir), []);
  close();
});

test("upload stores each kind and the file comes back at its url", async () => {
  const { base, dir, close } = await setup();
  for (const [buf, ext] of [[JPEG, "jpg"], [PNG, "png"], [WEBP, "webp"], [GIF, "gif"]]) {
    const r = await upload(base, buf);
    assert.strictEqual(r.status, 200);
    const { url } = await r.json();
    assert.match(url, new RegExp(`^/blog-img/bi_[a-f0-9]{20}\\.${ext}$`));
    const got = await fetch(base + url);
    assert.strictEqual(got.status, 200);
    assert.strictEqual(got.headers.get("x-long-cache"), "true");
    assert.ok(Buffer.from(await got.arrayBuffer()).equals(buf));
  }
  assert.strictEqual(fs.readdirSync(dir).length, 4);
  close();
});

test("upload refuses things that are not images", async () => {
  const { base, dir, close } = await setup();
  const r = await upload(base, Buffer.from("<html><script>alert(1)</script></html>"));
  assert.strictEqual(r.status, 400);
  const empty = await upload(base, Buffer.alloc(0));
  assert.strictEqual(empty.status, 400);
  assert.deepStrictEqual(fs.readdirSync(dir), []);
  close();
});

test("upload refuses files over the limit", async () => {
  const { base, dir, close } = await setup();
  const big = Buffer.concat([JPEG, Buffer.alloc(MAX_BYTES)]);
  const r = await upload(base, big).catch(() => ({ status: 413 })); // 伺服器中途斷線也算擋下
  assert.strictEqual(r.status, 413);
  assert.deepStrictEqual(fs.readdirSync(dir), []);
  close();
});

test("only uploaded blog images are served, nothing else in the folder", async () => {
  const { base, dir, close } = await setup();
  fs.writeFileSync(path.join(dir, "sp_" + "a".repeat(20) + ".jpg"), JPEG); // 報名照片：私人的
  fs.writeFileSync(path.join(dir, "secret.json"), "{}");
  for (const p of ["/blog-img/sp_" + "a".repeat(20) + ".jpg", "/blog-img/secret.json", "/blog-img/..%2Fsecret.json", "/blog-img/bi_" + "a".repeat(20) + ".svg"]) {
    const r = await fetch(base + p);
    assert.strictEqual(r.status, 404, p);
  }
  close();
});

test("other methods on the upload url are refused", async () => {
  const { base, close } = await setup();
  const r = await fetch(base + "/api/admin/post-image", { headers: { Authorization: "Bearer admin" } });
  assert.strictEqual(r.status, 405);
  close();
});
