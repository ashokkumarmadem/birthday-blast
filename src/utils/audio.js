let ac = null;
let master = null;
let soundOn = true;
let songEnds = 0;
let isPlayingSong = false;
let songListeners = [];

export function onSongStateChange(listener) {
  songListeners.push(listener);
  return () => {
    songListeners = songListeners.filter((l) => l !== listener);
  };
}

function notifySongState(playing) {
  isPlayingSong = playing;
  songListeners.forEach((l) => l(playing));
}

export function ensureAudio() {
  if (ac) {
    if (ac.state === "suspended") {
      ac.resume();
    }
    return;
  }
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    ac = new AudioContextClass();
    master = ac.createGain();
    master.gain.value = soundOn ? 0.75 : 0;
    master.connect(ac.destination);
  } catch (e) {
    ac = null;
  }
}

export function setSound(on) {
  soundOn = on;
  ensureAudio();
  if (master) {
    master.gain.value = soundOn ? 0.75 : 0;
  }
  return soundOn;
}

export function isSoundOn() {
  return soundOn;
}

export function chime(freq, t = null, dur = 1.4, vol = 0.22) {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const time = t ?? (ac.currentTime + 0.02);

  [[1, vol], [2, vol * 0.28], [3, vol * 0.08]].forEach(([mult, v]) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = "sine";
    o.frequency.value = freq * mult;
    g.gain.setValueAtTime(v, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g);
    g.connect(master);
    o.start(time);
    o.stop(time + dur);
  });
}

export function tapChime() {
  const notes = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5, D5, E5, G5, A5 pentatonic
  const note = notes[Math.floor(Math.random() * notes.length)];
  chime(note, null, 0.4, 0.12);
}

export function playSong() {
  ensureAudio();
  if (!ac || !master || !soundOn || ac.currentTime < songEnds) return;

  const N = {
    F4: 349.2, G4: 392, A4: 440, B4: 493.9,
    C5: 523.3, D5: 587.3, E5: 659.3, F5: 698.5, G5: 784
  };

  const tune = [
    ["G4", 0.75], ["G4", 0.25], ["A4", 1], ["G4", 1], ["C5", 1], ["B4", 2],
    ["G4", 0.75], ["G4", 0.25], ["A4", 1], ["G4", 1], ["D5", 1], ["C5", 2],
    ["G4", 0.75], ["G4", 0.25], ["G5", 1], ["E5", 1], ["C5", 1], ["B4", 1], ["A4", 2],
    ["F5", 0.75], ["F5", 0.25], ["E5", 1], ["C5", 1], ["D5", 1], ["C5", 3]
  ];

  let t = ac.currentTime + 0.1;
  notifySongState(true);

  tune.forEach(([note, beats]) => {
    chime(N[note], t, 1.2, 0.24);
    t += beats * 0.38;
  });

  songEnds = t;

  const durationMs = (t - ac.currentTime) * 1000;
  setTimeout(() => {
    notifySongState(false);
  }, durationMs);
}

export function pop() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;

  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime;

  o.frequency.setValueAtTime(750, t);
  o.frequency.exponentialRampToValueAtTime(80, t + 0.12);
  g.gain.setValueAtTime(0.4, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.15);
}

export function puff() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;

  const len = Math.floor(ac.sampleRate * 0.28);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);

  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }

  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();

  f.type = "bandpass";
  f.frequency.value = 900;
  g.gain.value = 0.55;

  s.buffer = buf;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start();
}

// -------------------------------------------------------------
// HYPER-REALISTIC ACOUSTIC PAPER & BOOK FLIP SYNTHESIZER
// -------------------------------------------------------------
export function pageCornerPeel() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const rand = (min, max) => min + Math.random() * (max - min);

  // Micro-burst of crisp parchment corner lift crackle
  const len = Math.floor(ac.sampleRate * 0.05);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  const s = ac.createBufferSource();
  s.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = rand(4200, 6800);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
}

export function pageFlipStart(isCover = false) {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const rand = (min, max) => min + Math.random() * (max - min);

  if (isCover) {
    // Heavy Hardcover Open/Turn
    // 1. Air displacement whoosh
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(rand(130, 150), t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.32);
    og.gain.setValueAtTime(0.001, t);
    og.gain.linearRampToValueAtTime(0.35, t + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(og);
    og.connect(master);
    o.start(t);
    o.stop(t + 0.34);

    // 2. Leather spine / cardboard hinge friction rustle
    const len = Math.floor(ac.sampleRate * 0.35);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * Math.pow(env, 1.2);
    }
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    f.type = "lowpass";
    f.frequency.setValueAtTime(1600, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.35);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    s.buffer = buf;
    s.connect(f);
    f.connect(g);
    g.connect(master);
    s.start(t);
    return;
  }

  // Ultra-Realistic Parchment Sheet Page Turn
  const duration = rand(0.32, 0.38);
  const sampleRate = ac.sampleRate;
  const numSamples = Math.floor(sampleRate * duration);
  const noiseBuffer = ac.createBuffer(1, numSamples, sampleRate);
  const data = noiseBuffer.getChannelData(0);

  // Micro-textured noise simulating paper fibers & aerodynamic friction
  for (let i = 0; i < numSamples; i++) {
    const progress = i / numSamples;
    const env = Math.sin(progress * Math.PI);
    data[i] = (Math.random() * 2 - 1) * Math.pow(env, 1.1);
  }

  const noiseSource = ac.createBufferSource();
  noiseSource.buffer = noiseBuffer;

  // Dynamic resonant bandpass filter tracking page rotation through air
  const bandpass = ac.createBiquadFilter();
  bandpass.type = "bandpass";
  const baseFreq = rand(1100, 1350);
  const peakFreq = rand(2400, 3200);
  bandpass.frequency.setValueAtTime(baseFreq, t);
  bandpass.frequency.exponentialRampToValueAtTime(peakFreq, t + duration * 0.42);
  bandpass.frequency.exponentialRampToValueAtTime(baseFreq * 0.7, t + duration);
  bandpass.Q.value = rand(1.8, 2.4);

  const noiseGain = ac.createGain();
  noiseGain.gain.setValueAtTime(0.0001, t);
  noiseGain.gain.linearRampToValueAtTime(0.48, t + duration * 0.28);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  noiseSource.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(master);
  noiseSource.start(t);

  // Initial crisp paper edge separation crackle
  const peelLen = Math.floor(sampleRate * 0.07);
  const peelBuf = ac.createBuffer(1, peelLen, sampleRate);
  const pData = peelBuf.getChannelData(0);
  for (let i = 0; i < peelLen; i++) {
    pData[i] = (Math.random() * 2 - 1) * (1 - i / peelLen);
  }
  const peelSrc = ac.createBufferSource();
  peelSrc.buffer = peelBuf;
  const peelFilter = ac.createBiquadFilter();
  peelFilter.type = "highpass";
  peelFilter.frequency.value = rand(3800, 5600);
  const peelGain = ac.createGain();
  peelGain.gain.setValueAtTime(0.24, t);
  peelGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
  peelSrc.connect(peelFilter);
  peelFilter.connect(peelGain);
  peelGain.connect(master);
  peelSrc.start(t);
}

export function pageFlipSettle(isCover = false) {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const rand = (min, max) => min + Math.random() * (max - min);

  if (isCover) {
    // Solid resonant book cover tabletop thump
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(rand(90, 110), t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.28);
    og.gain.setValueAtTime(0.001, t);
    og.gain.linearRampToValueAtTime(0.55, t + 0.02);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(og);
    og.connect(master);
    o.start(t);
    o.stop(t + 0.3);
    return;
  }

  // Soft low landing flap/flutter as the page settles onto the opposite leaf
  const flapOsc = ac.createOscillator();
  const flapGain = ac.createGain();
  flapOsc.type = "sine";
  flapOsc.frequency.setValueAtTime(rand(125, 155), t);
  flapOsc.frequency.exponentialRampToValueAtTime(50, t + 0.11);
  flapGain.gain.setValueAtTime(0.001, t);
  flapGain.gain.linearRampToValueAtTime(0.25, t + 0.02);
  flapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  flapOsc.connect(flapGain);
  flapGain.connect(master);
  flapOsc.start(t);
  flapOsc.stop(t + 0.12);

  // Soft paper tap on landing
  const tapLen = Math.floor(ac.sampleRate * 0.045);
  const tapBuf = ac.createBuffer(1, tapLen, ac.sampleRate);
  const tapData = tapBuf.getChannelData(0);
  for (let i = 0; i < tapLen; i++) {
    tapData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / tapLen, 2);
  }
  const tapSrc = ac.createBufferSource();
  tapSrc.buffer = tapBuf;
  const tapFilter = ac.createBiquadFilter();
  tapFilter.type = "bandpass";
  tapFilter.frequency.value = rand(2200, 3200);
  const tapGain = ac.createGain();
  tapGain.gain.setValueAtTime(0.12, t);
  tapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  tapSrc.connect(tapFilter);
  tapFilter.connect(tapGain);
  tapGain.connect(master);
  tapSrc.start(t);
}

export function pageFlipSound(isCover = false) {
  pageFlipStart(isCover);
  setTimeout(() => {
    pageFlipSettle(isCover);
  }, 260);
}

let lastScratchTime = 0;
export function scratchSound() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const now = performance.now();
  if (now - lastScratchTime < 45) return; // Throttling
  lastScratchTime = now;

  const len = Math.floor(ac.sampleRate * 0.06);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
  }

  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();

  f.type = "bandpass";
  f.frequency.value = 1600 + Math.random() * 800;
  f.Q.value = 1.2;
  g.gain.value = 0.18;

  s.buffer = buf;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start();
}

export function fireworkSound() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;

  const t = ac.currentTime;

  // 1. Low rumble boom
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(32, t + 0.35);
  g.gain.setValueAtTime(0.35, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.42);

  // 2. Crackle noise
  const len = Math.floor(ac.sampleRate * 0.3);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.08));
  }
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const gn = ac.createGain();
  f.type = "lowpass";
  f.frequency.value = 850;
  gn.gain.value = 0.22;
  s.buffer = buf;
  s.connect(f);
  f.connect(gn);
  gn.connect(master);
  s.start(t);
}

// Match strike + flame catching, used when each candle is lit.
export function ignite() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;

  const len = Math.floor(ac.sampleRate * 0.12);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  s.buffer = buf;
  f.type = "highpass";
  f.frequency.value = 2600;
  g.gain.setValueAtTime(0.22, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t);

  const wl = Math.floor(ac.sampleRate * 0.45);
  const wb = ac.createBuffer(1, wl, ac.sampleRate);
  const wd = wb.getChannelData(0);
  for (let i = 0; i < wl; i++) wd[i] = (Math.random() * 2 - 1) * Math.sin((i / wl) * Math.PI);
  const ws = ac.createBufferSource();
  const wf = ac.createBiquadFilter();
  const wg = ac.createGain();
  ws.buffer = wb;
  wf.type = "lowpass";
  wf.frequency.setValueAtTime(300, t + 0.06);
  wf.frequency.exponentialRampToValueAtTime(1200, t + 0.3);
  wg.gain.value = 0.3;
  ws.connect(wf); wf.connect(wg); wg.connect(master);
  ws.start(t + 0.06);
}

// Camera shutter click for the wish photo.
export function shutter() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  [0, 0.07].forEach((dt) => {
    const t = ac.currentTime + dt;
    const len = Math.floor(ac.sampleRate * 0.03);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    s.buffer = buf;
    f.type = "bandpass";
    f.frequency.value = 3000;
    g.gain.value = 0.35;
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t);
  });
}

let cachedDummyAudioUrl = null;

/**
 * Generate a gentle looping music-box WAV Blob URL as dummy fallback audio
 * when no custom audio file has been uploaded for a book.
 */
export function getDummyBookAudioUrl() {
  if (cachedDummyAudioUrl) return cachedDummyAudioUrl;
  if (typeof window === "undefined") return "";

  const sampleRate = 22050;
  const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 659.25];
  const noteSec = 0.45;
  const totalSamples = Math.floor(sampleRate * notes.length * noteSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalSamples * 2, true);

  const samplesPerNote = Math.floor(sampleRate * noteSec);
  for (let i = 0; i < totalSamples; i++) {
    const noteIdx = Math.min(notes.length - 1, Math.floor(i / samplesPerNote));
    const localT = (i % samplesPerNote) / sampleRate;
    const freq = notes[noteIdx];
    const env = Math.min(1, localT / 0.02) * Math.exp(-localT * 4.5);
    const val =
      (Math.sin(2 * Math.PI * freq * localT) +
        0.25 * Math.sin(4 * Math.PI * freq * localT)) *
      env *
      0.16;
    const pcm = Math.max(-1, Math.min(1, val));
    view.setInt16(44 + i * 2, pcm * 32767, true);
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  cachedDummyAudioUrl = URL.createObjectURL(blob);
  return cachedDummyAudioUrl;
}

/**
 * Smooth air whoosh for scene wipe transitions.
 */
export function whoosh(forward = true) {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const dur = 0.34;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const p = i / len;
    d[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * 0.7;
  }
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = "bandpass";
  f.Q.value = 1.4;
  f.frequency.setValueAtTime(forward ? 280 : 1200, t);
  f.frequency.exponentialRampToValueAtTime(forward ? 1400 : 320, t + dur);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.24, t + dur * 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.buffer = buf;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
}

/**
 * Subtle tension creak when pulling back the bowstring.
 */
export function bowDraw() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(240, t + 0.35);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.11, t + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.4);
}

/**
 * Elastic bowstring twang when the arrow is released.
 */
export function arrowTwang() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(320, t);
  o.frequency.exponentialRampToValueAtTime(115, t + 0.24);
  g.gain.setValueAtTime(0.32, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.28);
}

/**
 * Playful gift box rattle on taps before opening.
 */
export function giftShake(step = 1) {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const base = 360 + step * 90;
  [0, 0.09].forEach((dt, i) => {
    const t = ac.currentTime + dt;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(base + i * 70, t);
    o.frequency.exponentialRampToValueAtTime(base * 0.65, t + 0.08);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.1);
  });
}

/**
 * Rising sparkle arpeggio for celebrations, gift opens, and special moments.
 */
export function sparkleChime() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  let t = ac.currentTime + 0.02;
  notes.forEach((f) => {
    chime(f, t, 0.9, 0.16);
    t += 0.07;
  });
}

/**
 * Crisp wax-seal snap and paper unfold rustle for the letter scene.
 */
export function envelopeRustle() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const dur = 0.42;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.sin((i / len) * Math.PI);
    d[i] = (Math.random() * 2 - 1) * env;
  }
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = "bandpass";
  f.frequency.setValueAtTime(1400, t);
  f.frequency.exponentialRampToValueAtTime(2400, t + dur);
  f.Q.value = 0.9;
  g.gain.setValueAtTime(0.2, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.buffer = buf;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
}

/**
 * Light slide transition sound for the photo gallery carousel.
 */
export function slideWhoosh() {
  ensureAudio();
  if (!ac || !master || !soundOn) return;
  const t = ac.currentTime;
  const dur = 0.16;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = "highpass";
  f.frequency.value = 1800;
  g.gain.setValueAtTime(0.14, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.buffer = buf;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
}
