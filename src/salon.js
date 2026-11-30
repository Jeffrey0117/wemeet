// 揪可樂沙龍：職人＋免費課程（資料在 salon.json）。
// 這裡只整理成網頁要用的樣子：課程接上職人、擋掉格式不對的播放清單和不是 https 的連結。
// 收費都在 classroo，揪可樂不碰錢。
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const VIDEO_RE = /^[A-Za-z0-9_-]{11}$/;

const str = (v, max = 300) => String(v == null ? "" : v).trim().slice(0, max);
const https = (v) => (/^https:\/\/[^\s"'<>]+$/.test(str(v, 500)) ? str(v, 500) : "");

const salonView = (raw) => {
  const data = raw && typeof raw === "object" ? raw : {};
  const mentors = (Array.isArray(data.mentors) ? data.mentors : [])
    .filter((m) => m && str(m.id) && str(m.name))
    .map((m) => ({
      id: str(m.id, 40),
      name: str(m.name, 40),
      role: str(m.role, 20),
      avatar: str(m.avatar, 300).startsWith("/") ? str(m.avatar, 300) : https(m.avatar),
      intro: str(m.intro, 200),
      youtube: https(m.youtube),
      classroo: https(m.classroo),
    }));
  const byId = new Map(mentors.map((m) => [m.id, m]));
  const courses = (Array.isArray(data.courses) ? data.courses : [])
    .filter((c) => c && byId.has(str(c.mentor)) && ID_RE.test(str(c.playlist)) && VIDEO_RE.test(str(c.cover)))
    .map((c) => ({
      id: str(c.id, 40),
      title: str(c.title, 80),
      tag: str(c.tag, 12),
      playlist: str(c.playlist, 64),
      cover: str(c.cover, 11),
      desc: str(c.desc, 200),
      classroo: https(c.classroo),
      mentor: byId.get(str(c.mentor)),
    }));
  return { mentors, courses };
};

module.exports = { salonView };
