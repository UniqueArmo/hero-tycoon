'use strict';
/* audio.js – Soundeffekte & Musik (Sound-Agent).
   Alles synthetisch mit der Web Audio API erzeugt – keine Audiodateien.
   Öffentlich:  Sound.play(name), Sound.setMuted(bool), Sound.setMusic(bool),
                Sound.isMuted(), Sound.isMusic(), Sound.unlock()
   setMuted betrifft die Effekte, setMusic die Hintergrundmusik.
   Einstellungen: localStorage 'herotycoon_audio' = {muted, music}. */
const Sound = (() => {
  const KEY = 'herotycoon_audio';
  let cfg = {muted: false, music: true};
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} };

  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master, comp, sfxBus, musicBus, noiseBuf = null;
  let unlocked = false;

  function init() {
    if (ctx || !AC) return ctx;
    try { ctx = new AC(); } catch (e) { return null; }
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.005; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.8;
    sfxBus = ctx.createGain(); sfxBus.gain.value = cfg.muted ? 0 : 0.9;
    musicBus = ctx.createGain(); musicBus.gain.value = cfg.music ? 0.32 : 0;
    sfxBus.connect(master); musicBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    // gemeinsames Rauschen (1 s) für Whoosh, Hi-Hat, Bau-Geräusche
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /* ---------- iOS-Entsperrung: erst bei der ersten Geste ---------- */
  function unlock() {
    if (!init()) return;
    if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {});
    if (!unlocked) {
      unlocked = true;
      try { // stiller Buffer – entsperrt die Ausgabe in iOS Safari
        const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(0);
      } catch (e) {}
      if (cfg.music) Music.start();
    }
  }
  ['pointerdown', 'touchend', 'mousedown', 'keydown'].forEach(ev =>
    document.addEventListener(ev, unlock, {passive: true, capture: true}));

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (unlocked) ctx.resume().then(() => Music.resync()).catch(() => {});
  });
  window.addEventListener('pagehide', () => { if (ctx) ctx.suspend().catch(() => {}); });

  const ok = () => ctx && unlocked && ctx.state === 'running';

  /* ---------- Bausteine ---------- */
  // Ton mit Hüllkurve; opts: {type, vol, slide (Zielfrequenz), attack, dest, detune}
  function tone(f, t, dur, o = {}) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'triangle';
    osc.frequency.setValueAtTime(f, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    if (o.detune) osc.detune.value = o.detune;
    const v = o.vol == null ? 0.2 : o.vol, a = o.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o.dest || sfxBus);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  // gefiltertes Rauschen; opts: {vol, ftype, freq, freqTo, q, attack, dest}
  function noise(t, dur, o = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = dur > 0.9;
    f.type = o.ftype || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.freq || 1500, t);
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
    const v = o.vol == null ? 0.2 : o.vol, a = o.attack || 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(o.dest || sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const arp = (notes, t, step, o) => notes.forEach((m, i) => tone(mtof(m), t + i * step, o.dur || 0.25, o));

  /* ---------- Effekte ---------- */
  const SFX = {
    click(t) { tone(1800, t, 0.035, {type: 'sine', vol: 0.06, slide: 1200}); },
    // Notruf: je Typ (0..6) etwas höher/dringlicher
    spawn(t, d) {
      const k = clamp0(d && d.inc ? d.inc.type : 0, 0, 6);
      const base = 72 + k;            // C5 aufwärts
      const n = k >= 5 ? 3 : 2;       // große Notfälle: dreifach
      for (let i = 0; i < n; i++) {
        tone(mtof(base + 7), t + i * 0.16, 0.12, {type: 'sine', vol: 0.07});
        tone(mtof(base), t + i * 0.16 + 0.07, 0.1, {type: 'sine', vol: 0.06});
      }
    },
    bigSpawn(t) {
      for (let i = 0; i < 3; i++) tone(660, t + i * 0.28, 0.25, {type: 'triangle', vol: 0.1, slide: 990});
    },
    bossSpawn(t) {
      tone(55, t, 1.2, {type: 'sawtooth', vol: 0.12, slide: 45, attack: 0.05});
      arp([57, 56, 55, 50], t, 0.22, {type: 'square', vol: 0.06, dur: 0.3});
      noise(t, 1.0, {ftype: 'lowpass', freq: 400, freqTo: 120, vol: 0.12});
    },
    dispatch(t) {
      noise(t, 0.38, {ftype: 'bandpass', freq: 500, freqTo: 3500, q: 2, vol: 0.18, attack: 0.08});
      tone(300, t, 0.3, {type: 'sine', vol: 0.05, slide: 900, attack: 0.05});
    },
    arrive(t) {
      noise(t, 0.12, {ftype: 'lowpass', freq: 600, vol: 0.15});
      tone(140, t, 0.15, {type: 'sine', vol: 0.15, slide: 60});
    },
    solved(t, d) {
      arp([72, 76, 79, 84], t, 0.075, {type: 'triangle', vol: 0.11, dur: 0.22});
      tone(mtof(88), t + 0.3, 0.45, {type: 'sine', vol: 0.06});
      // Münz-/Stern-Klingeln
      tone(1975, t + 0.32, 0.12, {type: 'square', vol: 0.025});
      tone(2637, t + 0.38, 0.3, {type: 'square', vol: 0.025});
      if (d && d.value > 100) tone(3136, t + 0.46, 0.3, {type: 'sine', vol: 0.04});
    },
    missed(t) {
      tone(mtof(67), t, 0.2, {type: 'triangle', vol: 0.08});
      tone(mtof(62), t + 0.18, 0.35, {type: 'triangle', vol: 0.07, slide: mtof(60)});
    },
    poor(t) { tone(mtof(64), t, 0.12, {type: 'sine', vol: 0.09}); tone(mtof(60), t + 0.1, 0.25, {type: 'sine', vol: 0.08}); },
    nohero(t) { tone(mtof(69), t, 0.1, {type: 'sine', vol: 0.08}); tone(mtof(65), t + 0.09, 0.25, {type: 'sine', vol: 0.07}); },
    // Kauf-Varianten
    build(t) {
      for (let i = 0; i < 3; i++) {
        noise(t + i * 0.13, 0.08, {ftype: 'bandpass', freq: 900 + i * 200, q: 3, vol: 0.22});
        tone(180, t + i * 0.13, 0.07, {type: 'square', vol: 0.04, slide: 90});
      }
      arp([67, 72], t + 0.42, 0.08, {type: 'triangle', vol: 0.09, dur: 0.25});
    },
    recruit(t) {
      arp([67, 72, 76], t, 0.1, {type: 'square', vol: 0.05, dur: 0.16});
      tone(mtof(79), t + 0.3, 0.6, {type: 'square', vol: 0.05});
      tone(mtof(76), t + 0.3, 0.6, {type: 'triangle', vol: 0.07});
      tone(mtof(55), t + 0.3, 0.6, {type: 'triangle', vol: 0.08});
    },
    upgrade(t) {
      tone(1200, t, 0.04, {type: 'square', vol: 0.04});
      tone(mtof(79), t + 0.05, 0.12, {type: 'triangle', vol: 0.09});
      tone(mtof(84), t + 0.12, 0.22, {type: 'triangle', vol: 0.09});
    },
    district(t) {
      const ch = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]];
      ch.forEach((c, i) => c.forEach(m => tone(mtof(m), t + i * 0.2, i === 3 ? 1.1 : 0.22,
        {type: i === 3 ? 'triangle' : 'square', vol: i === 3 ? 0.07 : 0.035})));
      tone(mtof(36), t + 0.6, 1.1, {type: 'triangle', vol: 0.12});
      noise(t + 0.6, 0.9, {ftype: 'highpass', freq: 6000, vol: 0.05});
    },
    bossDefeated(t) {
      SFX.district(t);
      arp([84, 88, 91, 96], t + 0.9, 0.06, {type: 'sine', vol: 0.05, dur: 0.3});
    },
    questDone(t) {
      arp([76, 79, 84], t, 0.09, {type: 'triangle', vol: 0.09, dur: 0.3});
      tone(2637, t + 0.27, 0.35, {type: 'sine', vol: 0.04});
    },
  };
  SFX.buy = (t, d) => {
    const k = d && d.kind;
    (k === 'room' ? SFX.build : k === 'recruit' ? SFX.recruit : k === 'district' ? SFX.district : SFX.upgrade)(t, d);
  };
  function clamp0(v, a, b) { v = +v || 0; return v < a ? a : v > b ? b : v; }

  const MINGAP = {spawn: 1.5, click: 0.04, bigSpawn: 1, bossSpawn: 2, default: 0.07};
  const last = {};
  function play(name, data) {
    if (cfg.muted || !ok() || !SFX[name]) return;
    const now = ctx.currentTime, gap = MINGAP[name] || MINGAP.default;
    if (last[name] != null && now - last[name] < gap) return;
    last[name] = now;
    try { SFX[name](now + 0.01, data); } catch (e) {}
  }

  /* ---------- Musik: Look-ahead-Scheduler ---------- */
  const Music = (() => {
    const BPM = 96, STEP = 60 / BPM / 4;   // 16tel
    // C – G – Am – F | C – Em – F – G   (je ein Takt, 8 Takte Loop)
    const PROG = [
      [48, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]],
      [48, [60, 64, 67]], [40, [59, 64, 67]], [41, [60, 65, 69]], [43, [59, 62, 67]],
    ];
    // Melodie: [Takt, 16tel, Note, Länge in 16teln]
    const MEL = [
      [0, 0, 76, 3], [0, 4, 79, 2], [0, 8, 77, 2], [0, 10, 76, 2], [0, 12, 74, 4],
      [1, 0, 74, 3], [1, 4, 71, 2], [1, 8, 74, 4], [1, 12, 79, 4],
      [2, 0, 76, 3], [2, 4, 72, 2], [2, 8, 76, 2], [2, 10, 81, 2], [2, 12, 79, 4],
      [3, 0, 77, 4], [3, 6, 76, 2], [3, 8, 74, 2], [3, 10, 72, 6],
      [4, 0, 72, 2], [4, 2, 76, 2], [4, 4, 79, 4], [4, 10, 84, 2], [4, 12, 83, 4],
      [5, 0, 79, 4], [5, 8, 76, 4], [5, 12, 79, 4],
      [6, 0, 81, 3], [6, 4, 79, 2], [6, 8, 77, 2], [6, 10, 76, 2], [6, 12, 74, 4],
      [7, 0, 74, 4], [7, 4, 76, 2], [7, 8, 79, 8],
    ];
    const melAt = {};
    MEL.forEach(m => (melAt[m[0] * 16 + m[1]] = m));
    let timer = null, nextT = 0, step = 0, loopN = 0, out = null;

    function bus() {
      if (out) return out;
      out = ctx.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 4500;
      out.connect(musicBus);
      return out;
    }
    function schedule(s, t) {
      const bar = (s >> 4) % 8, pos = s & 15, [root, chord] = PROG[bar], o = bus();
      // Pad: weicher Akkord pro Takt
      if (pos === 0) chord.forEach((m, i) => tone(mtof(m), t, STEP * 16 + 0.1,
        {type: 'triangle', vol: 0.05, attack: 0.25, dest: o, detune: i ? 4 : -4}));
      // Bass: Grundton auf 1 und 3, Quinte auf "und" von 4
      if (pos === 0 || pos === 8) tone(mtof(root), t, STEP * 5, {type: 'triangle', vol: 0.2, dest: o});
      if (pos === 14) tone(mtof(root + 7), t, STEP * 2, {type: 'triangle', vol: 0.14, dest: o});
      // Arpeggio-Pluck auf Achteln (ab dem 2. Durchlauf dichter)
      if (pos % 2 === 0 && (loopN > 0 || bar >= 4)) {
        const m = chord[(pos / 2) % 3] + 12;
        tone(mtof(m), t, 0.14, {type: 'sine', vol: 0.035, dest: o});
      }
      // Melodie (jeder 2. Loop etwas leiser = Abwechslung)
      const me = melAt[bar * 16 + pos];
      if (me) {
        const v = loopN % 2 ? 0.035 : 0.055;
        tone(mtof(me[2]), t, STEP * me[3] * 0.95, {type: 'square', vol: v * 0.5, dest: o, attack: 0.02});
        tone(mtof(me[2]), t, STEP * me[3] * 0.95, {type: 'triangle', vol: v, dest: o, attack: 0.02});
      }
      // Percussion: sanfte Kick, Rim, Hi-Hat
      if (pos === 0 || pos === 8 || pos === 10) tone(110, t, 0.18, {type: 'sine', vol: 0.22, slide: 40, dest: o});
      if (pos === 4 || pos === 12) noise(t, 0.12, {ftype: 'bandpass', freq: 1800, q: 1.2, vol: 0.06, dest: o});
      if (pos % 2 === 0) noise(t, 0.04, {ftype: 'highpass', freq: 7000, vol: pos % 4 ? 0.025 : 0.04, dest: o});
    }
    function pump() {
      timer = null;
      if (!ctx || !cfg.music) return;
      if (ctx.state === 'running') {
        const now = ctx.currentTime;
        if (nextT < now) nextT = now + 0.05;      // nach Pause wieder einrasten
        while (nextT < now + 0.15) {
          schedule(step, nextT);
          nextT += STEP; step++;
          if (step % 128 === 0) loopN++;
        }
      }
      timer = setTimeout(pump, 40);
    }
    return {
      start() {
        if (!ctx || timer) return;
        musicBus.gain.cancelScheduledValues(ctx.currentTime);
        musicBus.gain.setValueAtTime(0.0001, ctx.currentTime);
        musicBus.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 1.5);
        nextT = 0; step = 0; pump();
      },
      stop() {
        if (timer) clearTimeout(timer);
        timer = null;
        if (ctx) {
          musicBus.gain.cancelScheduledValues(ctx.currentTime);
          musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
          musicBus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
        }
      },
      resync() { nextT = 0; },
    };
  })();

  /* ---------- Ereignisse einhängen ---------- */
  if (typeof Game !== 'undefined' && Game.on) {
    ['spawn', 'dispatch', 'arrive', 'solved', 'missed', 'buy', 'poor', 'nohero',
     'bigSpawn', 'bossSpawn', 'bossDefeated', 'questDone']
      .forEach(ev => Game.on(ev, d => play(ev, d)));
    // weitere Ereignisse aus features.js auf vorhandene Klänge legen
    const alias = {achievement: 'questDone', questClaim: 'questDone', rankUp: 'bossDefeated', prestige: 'bossDefeated',
      bigSolved: 'solved', bossHit: 'arrive', bigJoin: 'dispatch', bossEscaped: 'missed', bigFailed: 'missed',
      cheer: 'arrive'}; // 4.1: Anfeuern
    Object.keys(alias).forEach(ev => Game.on(ev, d => play(alias[ev], d)));
  }
  document.addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('button')) play('click');
  });

  return {
    play,
    unlock,
    setMuted(b) {
      cfg.muted = !!b; saveCfg();
      if (ctx) sfxBus.gain.setTargetAtTime(cfg.muted ? 0 : 0.9, ctx.currentTime, 0.02);
    },
    setMusic(b) {
      cfg.music = !!b; saveCfg();
      if (!ctx || !unlocked) return;
      if (cfg.music) Music.start(); else Music.stop();
    },
    isMuted: () => cfg.muted,
    isMusic: () => cfg.music,
  };
})();
