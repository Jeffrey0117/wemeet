// 揪咖（揪可樂的會員）名片：wemeet.pipee.tw/@名字
//
// 名片只放揪咖願意給人看的：暱稱、頭貼、職業、地區、一句話、IG、Quickky、參加過幾場。
// 年齡、性別、電話、LINE、email 永遠不出現在名片或任何公開 API。
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,29}$/;
// 跟網站路徑或品牌撞名的不給用
const RESERVED = new Set([
  "admin", "api", "blog", "salon", "about", "me", "signup", "sso", "e", "event", "events",
  "wemeet", "chillclub", "chill-club", "jeffrey-official", "official", "support", "help", "null", "undefined",
]);

const cleanSlug = (raw) =>
  String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[.\s]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 30);

const isValidSlug = (slug) => SLUG_RE.test(slug) && !RESERVED.has(slug);

/** 哪個揪咖用了這個網址（不分大小寫），沒有就 null。 */
const findBySlug = (members, slug) => {
  const want = String(slug || "").toLowerCase();
  return Object.values(members || {}).find((m) => m && m.slug && m.slug.toLowerCase() === want) || null;
};

/** 這個網址能不能給 sub 用：格式對、沒保留、沒被別人用。 */
const slugAvailable = (members, slug, sub) => {
  if (!isValidSlug(slug)) return false;
  const owner = findBySlug(members, slug);
  return !owner || owner.sub === sub;
};

/** 第一次幫揪咖取網址：先試 IG 帳號，再試暱稱裡的英數字，都不行就 k + 亂數。 */
const pickSlug = (members, member, random) => {
  const rand = random || (() => Math.random().toString(36).slice(2, 8));
  const tries = [cleanSlug(member.igHandle), cleanSlug(member.nickname)].filter((s) => s.length >= 2);
  for (const base of tries) {
    if (slugAvailable(members, base, member.sub)) return base;
    for (let n = 2; n < 10; n++) {
      const next = `${base.slice(0, 27)}-${n}`;
      if (slugAvailable(members, next, member.sub)) return next;
    }
  }
  for (let i = 0; i < 20; i++) {
    const next = "k" + rand();
    if (slugAvailable(members, next, member.sub)) return next;
  }
  return "";
};

const avatarOf = (m) => (m && (m.quickkyAvatar || m.avatar)) || "";

/** 正取、而且活動日期已經過了的場次，才算「參加過」。 */
const meetupsOf = (sub, signups, events, today) => {
  const day = today || new Date().toISOString().slice(0, 10);
  const pastIds = new Set((events || []).filter((e) => e && e.date && e.date < day).map((e) => e.id));
  const ids = new Set(
    (signups || []).filter((s) => s && s.memberSub === sub && s.eventId && !s.waitlisted && pastIds.has(s.eventId)).map((s) => s.eventId)
  );
  return ids.size;
};

const hasPublicCard = (m) => Boolean(m && m.slug && m.cardPublic !== false);

/** 名片頁要的資料；沒有公開名片就 null。 */
const cardView = (member, signups, events, today) => {
  if (!hasPublicCard(member)) return null;
  return {
    slug: member.slug,
    nickname: member.nickname || member.name || "揪咖",
    avatar: avatarOf(member),
    job: member.job || "",
    city: member.city || "",
    bio: member.bio || member.quickkyBio || "",
    igHandle: member.cardShowIg === false ? "" : String(member.igHandle || "").replace(/^@+/, ""),
    quickkyUrl: member.quickkyUrl || "",
    meetups: meetupsOf(member.sub, signups, events, today),
    since: String(member.createdAt || "").slice(0, 7),
  };
};

/** 活動頁「這場誰要來」：有公開名片的揪咖給頭貼和網址，其他人只給暱稱。 */
const comingTo = (eventId, signups, members) => {
  const rows = (signups || []).filter((s) => s && s.eventId === eventId && !s.waitlisted);
  const seen = new Set();
  const people = [];
  for (const s of rows) {
    const m = s.memberSub ? members[s.memberSub] : null;
    const key = s.memberSub || s.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (hasPublicCard(m)) {
      people.push({ name: String(m.nickname || s.name || "").slice(0, 12), avatar: avatarOf(m), slug: m.slug });
    } else {
      people.push({ name: String(s.name || "").slice(0, 12), avatar: "", slug: "" });
    }
  }
  return people.filter((p) => p.name);
};

/** 數字條：揪咖幾位、名片幾張、近 30 天辦了幾場。 */
const kakaStats = (members, events, today) => {
  const now = today ? new Date(today + "T00:00:00Z") : new Date();
  const day = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const list = Object.values(members || {}).filter(Boolean);
  return {
    kakas: list.length,
    cards: list.filter(hasPublicCard).length,
    events30: (events || []).filter((e) => e && e.date && e.date >= from && e.date <= day && e.status !== "hidden").length,
  };
};

module.exports = { cleanSlug, isValidSlug, findBySlug, slugAvailable, pickSlug, avatarOf, meetupsOf, hasPublicCard, cardView, comingTo, kakaStats };
