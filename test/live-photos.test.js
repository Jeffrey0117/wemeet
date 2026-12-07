const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { createLivePhotos, snapCode, isOpenDay, imageKind, pickForPost } = require("../src/live-photos");

// 1x1 JPEG
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=", "base64");
const DAY = "2026-12-08";
const NOON = Date.parse(DAY + "T12:00:00+08:00");
const SECRET = "admin-secret-for-tests";

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(server));
  });

const setup = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lp-"));
  const fake = { posts: [] };
  const trypost = await listen(async (req, res) => {
    if (req.headers.authorization !== "Bearer k") return res.writeHead(401).end("{}");
    if (req.method === "POST") {
      const form = await new Request("http://x", { method: "POST", headers: req.headers, body: req, duplex: "half" }).formData();
      fake.posts.push({ caption: form.get("caption"), account: form.get("account"), platform: form.get("platform"), replies: form.getAll("reply"), files: form.getAll("file").length });
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id: 77, scheduledAt: 1 }));
    } else res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ posts: [{ id: 77, status: "posted", url: "https://threads.net/x" }] }));
  });
  const route = createLivePhotos({
    dataPath: path.join(dir, "live-photos.json"),
    uploadsDir: dir,
    publicDir: dir,
    secret: SECRET,
    readEvents: () => [{ id: "ai-night", date: DAY }],
    sendJson: (res, code, body) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body)),
    sendFile: (res, file) => (fs.existsSync(file) ? res.writeHead(200).end(fs.readFileSync(file)) : res.writeHead(404).end()),
    requireAdmin: (req, res) => req.headers.authorization === "Bearer admin" || (res.writeHead(401).end("{}"), false),
    clientIp: () => "1.2.3.4",
    trypost: { url: `http://127.0.0.1:${trypost.address().port}`, key: "k", account: "we_i_meet" },
    now: () => NOON,
  });
  const site = await listen((req, res) => route(req, res, new URL(req.url, "http://x").pathname) || res.writeHead(404).end());
  const base = `http://127.0.0.1:${site.address().port}`;
  const close = () => {
    site.close();
    trypost.close();
  };
  return { base, fake, dir, close };
};

const upload = (base, c, data = "data:image/jpeg;base64," + JPEG.toString("base64")) =>
  fetch(base + "/api/snap/ai-night", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ c, data }) });
const admin = (base, suffix = "", body) =>
  fetch(base + "/api/admin/snap/ai-night" + suffix, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer admin", "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });

test("code is 4 digits and differs per event", () => {
  assert.match(snapCode(SECRET, "a"), /^\d{4}$/);
  assert.notStrictEqual(snapCode(SECRET, "a"), snapCode(SECRET, "b"));
  assert.notStrictEqual(snapCode(SECRET, "a"), snapCode("other", "a"));
});

test("only open around the event day", () => {
  const ev = { date: DAY };
  assert.ok(isOpenDay(ev, NOON));
  assert.ok(!isOpenDay(ev, NOON - 3 * 86400e3));
  assert.ok(!isOpenDay(ev, NOON + 2 * 86400e3));
});

test("only real JPG/PNG bytes", () => {
  assert.strictEqual(imageKind(JPEG), "jpg");
  assert.strictEqual(imageKind(Buffer.from("<svg onload=alert(1)>")), null);
});

test("post picks visible photos, at most the newest 20", () => {
  const photos = Array.from({ length: 25 }, (_, i) => ({ id: "p" + i, hidden: i === 24 }));
  const picked = pickForPost(photos);
  assert.strictEqual(picked.length, 20);
  assert.strictEqual(picked[0].id, "p4");
  assert.ok(!picked.some((p) => p.id === "p24"));
});

test("upload → wall → hide → post through PooPi with the reply", async () => {
  const { base, fake, close } = await setup();
  try {
    const code = snapCode(SECRET, "ai-night");
    assert.strictEqual((await upload(base, "0000" === code ? "1111" : "0000")).status, 403, "wrong code refused");
    assert.strictEqual((await upload(base, code, "data:image/svg+xml;base64,PHN2Zz4=")).status, 400, "not a photo refused");

    for (let i = 0; i < 3; i++) assert.strictEqual((await upload(base, code)).status, 200);
    const wall = await (await admin(base)).json();
    assert.strictEqual(wall.code, code);
    assert.strictEqual(wall.photos.length, 3);
    assert.strictEqual((await fetch(base + wall.photos[0].url)).status, 200, "photo is served");

    assert.strictEqual((await fetch(base + "/api/snap/ai-night?c=" + code).then((r) => r.json())).photos.length, 3);
    assert.strictEqual((await fetch(base + "/api/snap/ai-night?c=nope")).status, 403);

    await admin(base, "/hide", { photo: wall.photos[1].id, hidden: true });
    assert.strictEqual((await (await admin(base)).json()).willPost, 2);

    const posted = await admin(base, "/post", { caption: "我們正在小聚!!", replies: ["下一場見"] });
    assert.strictEqual(posted.status, 200);
    assert.deepStrictEqual(fake.posts, [{ caption: "我們正在小聚!!", account: "we_i_meet", platform: "threads", replies: ["下一場見"], files: 2 }]);

    assert.strictEqual((await admin(base, "/post", { caption: "again" })).status, 409, "no double post by accident");
    const after = await (await admin(base)).json();
    assert.strictEqual(after.posted.status, "posted");
    assert.strictEqual(after.posted.url, "https://threads.net/x");
  } finally {
    close();
  }
});

test("admin routes need the admin token", async () => {
  const { base, close } = await setup();
  try {
    assert.strictEqual((await fetch(base + "/api/admin/snap/ai-night")).status, 401);
  } finally {
    close();
  }
});
