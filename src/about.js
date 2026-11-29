// 「關於我」頁的資料：直接拿 Jeffrey 在 Quickky 的公開名片和卡片。
// Quickky 改了這裡就跟著變；十分鐘快取一次，Quickky 連不上就先用上次的。
const TTL = 10 * 60 * 1000;

const parseQuickkyUrl = (raw) => {
  try {
    const u = new URL(String(raw || ""));
    const slug = u.pathname.split("/").filter(Boolean)[0];
    return slug ? { origin: u.origin, slug } : null;
  } catch (err) {
    return null;
  }
};

const createAbout = ({ quickkyUrl, fetchImpl = fetch, now = () => Date.now() }) => {
  const target = parseQuickkyUrl(quickkyUrl);
  let cache = null;
  let cachedAt = 0;

  const getJson = async (path) => {
    const res = await fetchImpl(target.origin + path);
    if (!res.ok) throw new Error("quickky " + res.status);
    const body = await res.json();
    return body && body.data;
  };

  const fetchAll = async () => {
    const slug = encodeURIComponent(target.slug);
    const [profile, cards] = await Promise.all([
      getJson(`/api/public/profiles/${slug}`),
      getJson(`/api/public/profiles/${slug}/cards`),
    ]);
    const list = Array.isArray(cards) ? cards : [];
    const first = list[0];
    const full = first ? await getJson(`/api/cards/${encodeURIComponent(first.id)}`) : null;
    return {
      profile: {
        displayName: profile.displayName || "",
        avatarUrl: profile.avatarUrl || "",
        bio: profile.bio || "",
      },
      intro: full ? { title: full.title, emoji: full.emoji || first.emoji || null, blocks: full.blocks || [], url: first.url } : null,
      cards: list.slice(1),
      quickkyUrl: `${target.origin}/${target.slug}`,
    };
  };

  const load = async () => {
    if (!target) return null;
    if (cache && now() - cachedAt < TTL) return cache;
    try {
      cache = await fetchAll();
      cachedAt = now();
    } catch (err) {
      // 連不上：有舊的就繼續用舊的
    }
    return cache;
  };

  return { load };
};

module.exports = { parseQuickkyUrl, createAbout };
