// 側欄的「人氣統計」（學無名小站）：今日人氣、累積人氣。
// 資料：{ total, days: { "YYYY-MM-DD": n } }，每日數字只留最近 60 天。
const KEEP_DAYS = 60;

const clean = (s) => ({
  total: Number(s && s.total) || 0,
  days: s && s.days && typeof s.days === "object" ? s.days : {},
});

const addHit = (state, day) => {
  const s = clean(state);
  const days = { ...s.days, [day]: (Number(s.days[day]) || 0) + 1 };
  const kept = Object.keys(days).sort().slice(-KEEP_DAYS);
  return { total: s.total + 1, days: Object.fromEntries(kept.map((d) => [d, days[d]])) };
};

const countsOf = (state, day) => {
  const s = clean(state);
  return { today: Number(s.days[day]) || 0, total: s.total };
};

module.exports = { addHit, countsOf };
