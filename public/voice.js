// 首頁會員心得錄音：播放、真實波形、點波形跳轉、倍速。捲到附近才載入音檔。
(() => {
  const SVG = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="currentColor"';
  const PLAY = `<svg ${SVG} style="margin-left:2px"><polygon points="6 3 20 12 6 21 6 3"/></svg>`;
  const PAUSE = `<svg ${SVG}><rect x="5" y="4" width="4.5" height="16" rx="1.5"/><rect x="14.5" y="4" width="4.5" height="16" rx="1.5"/></svg>`;
  const BAR_COUNT = 48;
  const RATES = [1, 1.5, 2];
  const audios = [];

  const fmtTime = (s) => (Number.isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00");

  const drawBars = (wave, peaks) => {
    wave.textContent = "";
    return peaks.map((p) => {
      const b = document.createElement("i");
      b.style.height = Math.max(12, Math.round(p * 100)) + "%";
      wave.appendChild(b);
      return b;
    });
  };

  const realPeaks = (src) =>
    fetch(src)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        const ctx = new AC();
        return ctx.decodeAudioData(buf).then((ab) => {
          const data = ab.getChannelData(0);
          const block = Math.floor(data.length / BAR_COUNT);
          const peaks = Array.from({ length: BAR_COUNT }, (_, i) => {
            let max = 0;
            for (let j = i * block; j < (i + 1) * block; j += 40) max = Math.max(max, Math.abs(data[j]));
            return max;
          });
          ctx.close();
          const top = Math.max(...peaks) || 1;
          return peaks.map((p) => Math.max(0.12, p / top));
        });
      });

  const initCard = (card) => {
    const src = card.dataset.src;
    const btn = card.querySelector(".hv-vc-play");
    const wave = card.querySelector(".hv-vc-wave");
    const cur = card.querySelector(".hv-vc-cur");
    const total = card.querySelector(".hv-vc-total");
    const rateBtn = card.querySelector(".hv-vc-rate");
    if (!src || !btn || !wave) return;

    const audio = new Audio(src);
    audio.preload = "metadata";
    audios.push(audio);

    let bars = drawBars(wave, Array.from({ length: BAR_COUNT }, (_, i) => Math.min(0.3 + 0.35 * Math.abs(Math.sin(i * 0.6)), 1)));
    realPeaks(src).then((p) => { if (p) bars = drawBars(wave, p); }).catch(() => {});

    const setBtn = () => {
      btn.innerHTML = audio.paused ? PLAY : PAUSE;
      card.classList.toggle("is-playing", !audio.paused);
    };
    const playSolo = () => {
      audios.forEach((a) => { if (a !== audio) a.pause(); });
      audio.play().catch(() => {});
    };

    let rateIdx = 0;
    rateBtn.addEventListener("click", () => {
      rateIdx = (rateIdx + 1) % RATES.length;
      audio.playbackRate = RATES[rateIdx];
      rateBtn.textContent = RATES[rateIdx] + "x";
    });
    btn.addEventListener("click", () => (audio.paused ? playSolo() : audio.pause()));
    audio.addEventListener("play", setBtn);
    audio.addEventListener("pause", setBtn);
    audio.addEventListener("ended", () => { audio.currentTime = 0; setBtn(); });
    audio.addEventListener("loadedmetadata", () => { total.textContent = " / " + fmtTime(audio.duration); });
    audio.addEventListener("timeupdate", () => {
      const ratio = audio.currentTime / (audio.duration || 1);
      bars.forEach((b, i) => b.classList.toggle("played", i / bars.length < ratio));
      cur.textContent = fmtTime(audio.currentTime);
    });
    wave.addEventListener("click", (e) => {
      if (!audio.duration) return;
      const rect = wave.getBoundingClientRect();
      audio.currentTime = ((e.clientX - rect.left) / rect.width) * audio.duration;
      if (audio.paused) playSolo();
    });
    setBtn();
  };

  const section = document.getElementById("voices");
  if (!section) return;
  const start = () => section.querySelectorAll(".hv-vc[data-src]").forEach(initCard);
  if (!("IntersectionObserver" in window)) return start();
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    start();
  }, { rootMargin: "600px 0px" });
  io.observe(section);
})();
