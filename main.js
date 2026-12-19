'use strict';
/* main.js – Start & Spielschleife (Koordinator) */
// ==== Start
function catchUp(sec) {
  sec = Math.min(sec, 8 * 3600);
  if (sec < 2) return 0;
  const before = S.pts;
  const step = sec > 600 ? 1 : 0.25;
  for (let t = 0; t < sec; t += step) tick(step, false);
  return S.pts - before;
}
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  time += dt;
  tick(dt, true);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  draw(dt);
  updateUI(false);
  requestAnimationFrame(frame);
}

load();
initStart();
buildMap(); spawnCars(); resize();
if (R('leitstelle') > 0) {
  const away = (Date.now() - S.last) / 1000;
  if (away > 60) {
    const got = catchUp(away);
    if (got > 0) setTimeout(() => { modal(`<h3>Willkommen zurück! 🦸</h3><p>Deine Leitstelle hat die Helden weiter losgeschickt.<br>Verdient: <b style="color:#ffcf4a;font-size:20px">${fmt(got)} ⭐</b></p><div class="btnrow"><button class="primary" id="mOk">Super!</button></div>`); $('mOk').onclick = closeModal; }, 300);
    rt.forEach(h => { h.st = 'idle'; h.x = HQ_POS.x; h.y = HQ_POS.y; h.inc = null; }); incidents = [];
  }
}
spawnIncident();
setInterval(save, 5000);
requestAnimationFrame(frame);

