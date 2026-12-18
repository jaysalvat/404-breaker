// Chiptune : quatre voix comme sur une console 8 bits, tout est synthétisé.
//   deux ondes carrées (mélodie + écho, arpèges d'accords), un triangle (basse), du bruit (batterie)
// Aucun filtre, aucune réverbération, des enveloppes dures.

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PENTA = [0, 3, 5, 7, 10];
const deg = (root, d) => root + MINOR[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

// Mélodies en croches, 4 mesures par section : degré de la gamme mineure, _ = note tenue, R = silence
function parse(text) {
  const tok = text.trim().split(/\s+/);
  const events = {};
  for (let i = 0; i < tok.length; i++) {
    if (tok[i] === '_' || tok[i] === 'R') continue;
    let len = 1;
    while (tok[i + len] === '_') len++;
    events[i] = { d: Number(tok[i]), len };
  }
  return events;
}

// chords : [demi-tons depuis la tonique, 'm' | 'M'], une case par mesure
const SONGS = [
  {
    bpm: 150, root: 57,
    A: { chords: [[0, 'm'], [8, 'M'], [10, 'M'], [0, 'm']], lead: parse(`
      7 _ 4 7 9 _ 7 4     9 _ 7 5 7 _ 9 _
      10 _ 8 6 8 _ 10 _   11 _ 9 7 11 9 7 _`) },
    B: { chords: [[8, 'M'], [10, 'M'], [7, 'm'], [0, 'm']], lead: parse(`
      5 7 9 7 12 _ 9 _    6 8 10 8 13 _ 10 _
      11 _ 8 _ 6 8 11 8   9 _ 8 _ 7 _ _ R`) },
  },
  {
    bpm: 160, root: 50,
    A: { chords: [[0, 'm'], [0, 'm'], [8, 'M'], [10, 'M']], lead: parse(`
      7 R 7 R 9 7 4 R     7 R 7 R 9 7 11 _
      12 _ 9 7 9 _ 7 5    10 _ 8 6 8 _ 10 _`) },
    B: { chords: [[5, 'm'], [7, 'm'], [8, 'M'], [10, 'M']], lead: parse(`
      10 _ 7 5 7 _ 10 _   11 _ 8 6 8 _ 11 _
      12 _ 9 _ 12 14 12 9 13 _ 10 _ 8 10 13 _`) },
  },
  {
    bpm: 172, root: 52,
    A: { chords: [[0, 'm'], [8, 'M'], [10, 'M'], [0, 'm']], lead: parse(`
      7 _ 9 7 11 _ 9 7    12 _ 9 7 9 _ 7 _
      13 _ 10 8 10 _ 8 _  11 _ 9 7 4 _ 7 _`) },
    B: { chords: [[8, 'M'], [10, 'M'], [7, 'M'], [7, 'M']], lead: parse(`
      9 7 5 7 9 7 12 _    10 8 6 8 10 8 13 _
      11 _ 8 _ 11 _ 8 _   11 11 R 11 11 R 15 _`) },
  },
];

const BASS = [0, 0, 12, 0, 7, 0, 12, 7];                 // croches : fondamentale, octave, quinte
const ARP_GATE = 'x.x.x.xxx.x.x.xx';                      // rythme des accords arpégés

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('404breaker.muted') === '1';
    this.song = SONGS[0];
    this.step = 0;
    this.nextTime = 0;
    this.intensity = 0.3;
  }

  // Niveau de n bandes de fréquences de la musique, de 0 à 1 (null tant que le son n'est pas lancé)
  levels(n) {
    if (!this.analyser || this.ctx.state !== 'running') return null;
    this.analyser.getByteFrequencyData(this.spectrum);
    const out = [], top = 80;              // ~0 à 7 kHz, là où vivent les voix du morceau
    for (let i = 0; i < n; i++) {
      const a = Math.round(1 + (top - 1) * (i / n) ** 1.8), b = Math.max(a + 1, Math.round(1 + (top - 1) * ((i + 1) / n) ** 1.8));
      let peak = 0;
      for (let k = a; k < b; k++) peak = Math.max(peak, this.spectrum[k]);
      out.push(peak / 255);
    }
    return out;
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    this.master.connect(comp).connect(ctx.destination);
    this.music = ctx.createGain(); this.music.gain.value = 0.7; this.music.connect(this.master);
    // Analyseur branché sur la musique seule : il alimente la petite forme d'onde de l'interface
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.2;
    this.music.connect(this.analyser);
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);

    // Ondes carrées à rapport cyclique variable (12,5 %, 25 %, 50 %)
    this.waves = {};
    for (const [name, duty] of [['p12', 0.125], ['p25', 0.25], ['p50', 0.5]]) {
      const n = 40, real = new Float32Array(n), imag = new Float32Array(n);
      for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      this.waves[name] = ctx.createPeriodicWave(real, imag);
    }

    // Bruit « escalier » : chaque valeur est tenue quelques échantillons, comme un générateur 8 bits
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0, v = 0; i < nd.length; i++) { if (i % 6 === 0) v = Math.random() < 0.5 ? -1 : 1; nd[i] = v; }
    this.noiseBuf = nb;

    this.nextTime = ctx.currentTime + 0.1;
    setInterval(() => this.tick(), 25);
  }

  suspend() { this.ctx?.suspend(); }
  resume() { this.ctx?.resume(); }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('404breaker.muted', this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  setSong(i) {
    const song = SONGS[i % SONGS.length];
    if (song === this.song && this.step) return;
    this.song = song;
    this.step = 0;
  }

  // ---- les voix -------------------------------------------------------------

  // seq : suite de fréquences enchaînées toutes les `every` secondes (arpège ultra-rapide)
  tone(dest, { wave = 'p25', f, to, seq, every = 0.03, t, dur, g = 0.1, decay = 1, vib }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    if (wave === 'tri') o.type = 'triangle'; else o.setPeriodicWave(this.waves[wave]);
    if (seq) {
      for (let i = 0; i * every < dur; i++) o.frequency.setValueAtTime(seq[i % seq.length], t + i * every);
    } else {
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    }
    if (vib) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 6.5; depth.gain.value = f * 0.012;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t + 0.14); lfo.stop(t + dur + 0.02);
    }
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(g, t + 0.002);
    amp.gain.linearRampToValueAtTime(g * decay, t + Math.max(0.004, dur - 0.008));
    amp.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(amp).connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(dest, { t, dur, g = 0.2, rate = 1, rateTo }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.setValueAtTime(rate, t);
    if (rateTo) src.playbackRate.exponentialRampToValueAtTime(rateTo, t + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(g, t);
    amp.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(amp).connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.02);
  }

  // ---- séquenceur -----------------------------------------------------------

  tick() {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    const sd = 60 / this.song.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.schedule(this.step, this.nextTime, sd);
      this.step++;
      this.nextTime += sd;
    }
  }

  schedule(s, t, sd) {
    const I = this.intensity;
    if (I <= 0) return;
    const { root } = this.song;
    const st = s % 16;
    const bar = Math.floor(s / 16) % 4;
    const pass = Math.floor(s / 64) % 4;            // A A B B
    const part = pass < 2 ? this.song.A : this.song.B;
    const [off, kind] = part.chords[bar];
    const third = kind === 'm' ? 3 : 4;
    const M = this.music;

    let cr = root + off; while (cr > root + 11) cr -= 12;
    let bass = cr; while (bass > 51) bass -= 12; while (bass < 40) bass += 12;
    const arpBase = cr + (root < 55 ? 12 : 0);

    // Triangle : basse
    if (st % 2 === 0) this.tone(M, { wave: 'tri', f: mtof(bass + BASS[st / 2]), t, dur: sd * 1.7, g: 0.3 });

    // Carré 2 : accords arpégés à toute vitesse
    if (I > 0.2 && ARP_GATE[st] === 'x') {
      const seq = [arpBase, arpBase + third, arpBase + 7, arpBase + 12].map(mtof);
      this.tone(M, { wave: 'p50', seq, every: sd / 3, t, dur: sd * 0.95, g: 0.038, decay: 0.5 });
    }

    // Bruit : batterie
    if (I > 0.4) {
      const fill = bar === 3 && st >= 12 && pass % 2 === 1;   // roulement en fin de section
      if (st === 0 || st === 8 || st === 10) {
        this.tone(M, { wave: 'tri', f: 170, to: 45, t, dur: 0.11, g: 0.5 });
        this.hiss(M, { t, dur: 0.03, g: 0.12, rate: 0.3 });
      }
      if (st === 4 || st === 12 || fill) this.hiss(M, { t, dur: 0.1, g: fill ? 0.16 : 0.2, rate: 1.1 });
      if (st % 2 === 0) this.hiss(M, { t, dur: st % 4 === 2 ? 0.06 : 0.025, g: 0.06, rate: 2.6 });
      else if (I > 0.85) this.hiss(M, { t, dur: 0.02, g: 0.035, rate: 2.6 });
    }

    // Carré 1 : mélodie, avec son écho une croche pointée plus tard
    if (I > 0.5 && st % 2 === 0) {
      const ev = part.lead[bar * 8 + st / 2];
      if (ev) {
        const f = mtof(deg(root + 12, ev.d));
        const dur = sd * 2 * ev.len * 0.92;
        const wave = pass % 2 ? 'p12' : 'p25';
        this.tone(M, { wave, f, t, dur, g: 0.085, decay: 0.55, vib: ev.len >= 2 });
        if (I > 0.6) this.tone(M, { wave, f, t: t + sd * 3, dur: Math.min(dur, sd * 2), g: 0.026, decay: 0.5 });
      }
    }
  }

  // ---- bruitages ------------------------------------------------------------

  get now() { return this.ctx.currentTime; }
  get ok() { return this.ctx && this.ctx.state === 'running'; }
  note(n) { return mtof(this.song.root + n); }

  // Suite de notes sur une seule voix carrée
  riff(notes, { step = 0.06, wave = 'p25', g = 0.11, hold = 1 } = {}) {
    if (!this.ok) return;
    notes.forEach((n, i) => {
      if (n === null) return;
      const last = i === notes.length - 1;
      this.tone(this.sfx, { wave, f: this.note(n), t: this.now + i * step, dur: step * (last ? hold + 1 : 0.95), g, decay: last ? 0.3 : 0.8 });
    });
  }

  // Brique : un « ding » en deux temps qui grimpe la gamme avec le combo
  brick(combo) {
    if (!this.ok) return;
    const i = Math.min(combo, 14);
    const n = this.note(12 + PENTA[i % 5] + 12 * Math.floor(i / 5));
    const t = this.now;
    this.tone(this.sfx, { wave: 'p25', f: n, t, dur: 0.035, g: 0.1 });
    this.tone(this.sfx, { wave: 'p25', f: n * 2, t: t + 0.035, dur: 0.09, g: 0.1, decay: 0.2 });
  }

  paddle() { if (this.ok) this.tone(this.sfx, { wave: 'p50', f: this.note(0), to: this.note(-7), t: this.now, dur: 0.07, g: 0.13 }); }
  wall() { if (this.ok) this.tone(this.sfx, { wave: 'tri', f: this.note(24), t: this.now, dur: 0.04, g: 0.25 }); }

  metal() {
    if (!this.ok) return;
    const t = this.now;
    this.tone(this.sfx, { wave: 'p12', f: 2637, t, dur: 0.03, g: 0.07 });
    this.tone(this.sfx, { wave: 'p12', f: 3729, t: t + 0.03, dur: 0.07, g: 0.07, decay: 0.2 });
  }

  explosion() {
    if (!this.ok) return;
    const t = this.now;
    this.hiss(this.sfx, { t, dur: 0.55, g: 0.4, rate: 0.9, rateTo: 0.08 });
    this.tone(this.sfx, { wave: 'tri', f: 140, to: 30, t, dur: 0.35, g: 0.6 });
  }

  launch() { if (this.ok) this.tone(this.sfx, { wave: 'p25', f: this.note(0), to: this.note(24), t: this.now, dur: 0.12, g: 0.1 }); }
  laser() { if (this.ok) this.tone(this.sfx, { wave: 'p12', f: 1900, to: 260, t: this.now, dur: 0.09, g: 0.06 }); }
  start() { this.riff([12, 19, 24], { step: 0.07, hold: 2 }); }

  bonus() { this.riff([12, 16, 19, 24, 28], { step: 0.045, hold: 2 }); }
  malus() { this.riff([12, 6, 11, 5], { step: 0.08, wave: 'p50', hold: 1.5 }); }
  extraLife() { this.riff([16, 19, 28, 24, 26, 31], { step: 0.09, wave: 'p12', g: 0.12, hold: 2 }); }
  clear() { this.riff([12, 12, 12, 15, null, 17, 19, null, 24], { step: 0.11, wave: 'p25', g: 0.13, hold: 4 }); }
  gameOver() { this.riff([12, null, 7, null, 3, 2, 0], { step: 0.2, wave: 'p50', g: 0.12, hold: 3 }); }

  alarm() { this.riff([12, 18, 12, 18, 12, 18], { step: 0.16, wave: 'p50', g: 0.11, hold: 1 }); }

  // Coup porté au boss : un choc grave, qui monte avec le combo
  bossHit(combo) {
    if (!this.ok) return;
    const t = this.now;
    this.tone(this.sfx, { wave: 'p50', f: this.note(Math.min(combo, 12)), to: this.note(-12), t, dur: 0.14, g: 0.13 });
    this.hiss(this.sfx, { t, dur: 0.09, g: 0.2, rate: 0.6 });
  }

  alienShot() { if (this.ok) this.tone(this.sfx, { wave: 'p50', f: 520, to: 130, t: this.now, dur: 0.16, g: 0.07 }); }
  saucer() { this.riff([24, 30, 24, 30, 24, 30, 24, 30], { step: 0.07, wave: 'p12', g: 0.07 }); }
  shield() { this.riff([0, 7, 12, 19, 24], { step: 0.05, wave: 'p50', hold: 3 }); }
  warp() { this.riff([24, 18, 23, 17, 22, 16, 21, 15, 12], { step: 0.055, wave: 'p12', g: 0.12, hold: 4 }); }

  stun() {
    if (!this.ok) return;
    const t = this.now;
    this.hiss(this.sfx, { t, dur: 0.25, g: 0.3, rate: 0.7, rateTo: 0.2 });
    this.tone(this.sfx, { wave: 'p50', f: 300, to: 70, t, dur: 0.3, g: 0.12 });
  }

  shieldBreak() {
    if (!this.ok) return;
    const t = this.now;
    this.hiss(this.sfx, { t, dur: 0.2, g: 0.2, rate: 2.2, rateTo: 0.6 });
    this.tone(this.sfx, { wave: 'p12', f: this.note(31), to: this.note(12), t, dur: 0.2, g: 0.09 });
  }

  lost() {
    if (!this.ok) return;
    const t = this.now;
    this.tone(this.sfx, { wave: 'p50', f: this.note(12), to: this.note(-12), t, dur: 0.6, g: 0.13, vib: true });
    this.hiss(this.sfx, { t: t + 0.05, dur: 0.4, g: 0.14, rate: 0.5, rateTo: 0.1 });
  }
}
