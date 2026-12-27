// The opening animation: the owner's video, played as scenes. Shared by electron/splash.html and Splash.
// Scenes 1 and 2 (the ball grows, the fork rises) play once, then scene 3 (the logo flowing) repeats
// until the app is ready. Nothing waits for it to finish.
//
// Frames are copied to a canvas, one for each video frame, so the size correction always matches the
// frame on screen (otherwise the picture shivers) and the circle's edge never moves.
globalThis.playPreloader = function (video, loopOnly, onFail) {
  const START = 0.75, FORK = 1.5, LOOP = 4.5, END = 9.9, BLEND = 0.8;
  // The ball in the 1280x720 video: its centre, and its radius at each second. It slowly zooms.
  const X = 638.5, Y = 364;
  const R = [[0.75, 166], [1, 213], [1.25, 232], [1.5, 247], [2, 255], [3, 271], [4, 278], [4.5, 280], [10, 291]];
  const radius = (t) => {
    const i = R.findIndex(([at]) => at >= t);
    if (i <= 0) return (i === 0 ? R[0] : R[R.length - 1])[1];
    const [[a, x], [b, y]] = [R[i - 1], R[i]];
    return x + ((y - x) * (t - a)) / (b - a);
  };
  // The ball a little slower than filmed, the fork coming in a little faster, the flow as filmed.
  const speed = (t) => (looping || t >= LOOP ? 1 : t < FORK ? 0.85 : 1.3);

  const size = video.clientWidth || 240;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.round(size * (globalThis.devicePixelRatio || 1));
  canvas.style.width = canvas.style.height = `${size}px`;
  canvas.setAttribute("aria-hidden", "true");
  video.after(canvas);
  // Still on the page, or the browser stops handing out frames.
  Object.assign(video.style, { position: "absolute", opacity: "0", pointerEvents: "none" });
  const ctx = canvas.getContext("2d");
  const k = canvas.width / 720;
  // The last frame before jumping back, faded out over the first frames after it.
  const last = document.createElement("canvas");
  last.width = last.height = canvas.width;

  let frame = 0, looping = loopOnly, jumped = false, stopped = false;
  const perFrame = "requestVideoFrameCallback" in video;
  const next = () => {
    frame = perFrame ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
  };
  const jump = () => {
    last.getContext("2d").drawImage(canvas, 0, 0);
    jumped = true;
    video.currentTime = LOOP;
  };
  function draw(_, data) {
    const t = data ? data.mediaTime : video.currentTime;
    const r = radius(t), shown = Math.min(r, radius(LOOP));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(360 * k, Y * k, (shown - 4) * k, 0, 2 * Math.PI);
    ctx.clip();
    const mix = jumped && t >= LOOP ? (t - LOOP) / BLEND : 1;
    if (mix < 1) ctx.drawImage(last, 0, 0);
    ctx.globalAlpha = Math.min(1, Math.max(0, mix));
    ctx.translate(360 * k, Y * k);
    ctx.scale((shown / r) * k, (shown / r) * k);
    ctx.drawImage(video, -X, -Y);
    ctx.restore();
    if (t >= LOOP) looping = true;
    if (video.playbackRate !== speed(t)) video.playbackRate = speed(t);
    if (t >= END && !video.seeking) jump();
    next();
  }
  const begin = () => {
    video.currentTime = looping ? LOOP : START;
    video.play().catch(onFail);
    next();
  };
  const again = () => { jump(); video.play().catch(onFail); };
  video.muted = true;
  video.addEventListener("ended", again);
  video.addEventListener("error", onFail);
  if (video.readyState >= 1) begin();
  else video.addEventListener("loadedmetadata", begin, { once: true });
  // Jumping back to a scene needs a video that can seek. A cached or simple server answer cannot, so
  // over http the file is read whole first. The desktop window opens it straight from disk.
  const src = video.dataset.src;
  if (location.protocol === "file:") video.src = src;
  else {
    globalThis.preloaderFile ??= fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(r.status))).then((b) => URL.createObjectURL(b));
    globalThis.preloaderFile.then((url) => { if (!stopped) video.src = url; }, () => { globalThis.preloaderFile = undefined; onFail(); });
  }
  return () => {
    stopped = true;
    if (perFrame) video.cancelVideoFrameCallback(frame);
    else cancelAnimationFrame(frame);
    canvas.remove();
    video.removeEventListener("ended", again);
    video.removeEventListener("error", onFail);
    video.removeEventListener("loadedmetadata", begin);
  };
};
