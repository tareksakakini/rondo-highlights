// Paste into the console of the live site (https://rondohighlights.com) in a browser that is
// in the country being checked, then: copy(JSON.stringify(await __embedRun(LIST)))
// LIST comes from `npm run eval:embed -- --country=US` ([[handle, videoId], ...]).
// Each video plays muted in a small YouTube IFrame API player, the way the site plays it:
//   plays           it started playing
//   refused:<code>  the player refused it (101/150: the channel disallows embedding there)
//   timeout         neither within the time limit (usually a slow load: retry it alone)
// Add the results to eval/embed-checks.jsonl ({at, cc, handle, v, result, origin}).
window.__embedRun = async function (list, batch = 10, timeoutMs = 20000) {
  if (!window.YT?.Player) {
    await new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); res(); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999;display:flex;flex-wrap:wrap;width:100vw';
  document.body.appendChild(box);
  const out = [];
  const one = ([handle, v]) => new Promise((resolve) => {
    const d = document.createElement('div');
    box.appendChild(d);
    let done = false, p;
    const fin = (result) => { if (done) return; done = true; out.push({ handle, v, result }); try { p.destroy(); } catch {} resolve(); };
    const t = setTimeout(() => fin('timeout'), timeoutMs);
    p = new YT.Player(d, {
      width: 160, height: 90, videoId: v,
      playerVars: { autoplay: 1, mute: 1, playsinline: 1, origin: location.origin },
      events: {
        onReady: (e) => { e.target.mute(); e.target.playVideo(); },
        onStateChange: (e) => { if (e.data === 1) { clearTimeout(t); fin('plays'); } },
        onError: (e) => { clearTimeout(t); fin(`refused:${e.data}`); },
      },
    });
  });
  for (let i = 0; i < list.length; i += batch) await Promise.all(list.slice(i, i + batch).map(one));
  box.remove();
  return out;
};
