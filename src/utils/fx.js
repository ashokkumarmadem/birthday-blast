import { fireworkSound } from "./audio";

export const COLORS = ["#ffc22e", "#c8155b", "#00a7b5", "#f2542d", "#4cc9f0", "#fff4e6", "#ffd700", "#ff70a6"];

let canvas = null;
let ctx = null;
let parts = [];
let running = false;
let isReducedMotion = false;

if (typeof window !== "undefined") {
  isReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function initFx(canvasElement) {
  canvas = canvasElement;
  if (!canvas) return;
  ctx = canvas.getContext("2d");
  sizeFx();
  window.addEventListener("resize", sizeFx);
}

export function destroyFx() {
  window.removeEventListener("resize", sizeFx);
  canvas = null;
  ctx = null;
  parts = [];
  running = false;
}

export function sizeFx() {
  if (!canvas || !ctx) return;
  const r = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * r;
  canvas.height = window.innerHeight * r;
  ctx.setTransform(r, 0, 0, r, 0, 0);
}

function add(p) {
  if (isReducedMotion || parts.length > 850) return;
  parts.push(p);
  if (!running) {
    running = true;
    requestAnimationFrame(tick);
  }
}

function tick() {
  if (!ctx || !canvas) {
    running = false;
    return;
  }
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  parts = parts.filter((p) => p.life > 0 && p.y < window.innerHeight + 40);

  for (const p of parts) {
    p.vy += p.g;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx;
    p.y += p.vy;
    p.life--;
    p.rot += p.spin;

    ctx.globalAlpha = Math.min(1, p.life / p.fade);
    ctx.fillStyle = p.c;

    if (p.sparkle) {
      // 4-pointed shimmering star
      const s = p.s * (0.8 + Math.sin(p.rot * 3) * 0.4);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(0, 0, s, 0);
      ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0);
      ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
      ctx.restore();
    } else if (p.round) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, 7);
      ctx.fill();
    } else if (p.heart) {
      const s = p.s;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(p.rot) * 0.4);
      ctx.beginPath();
      ctx.moveTo(0, s);
      ctx.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.8, -s * 1.3, 0, -s * 0.4);
      ctx.bezierCurveTo(s * 0.8, -s * 1.3, s * 1.6, -s * 0.2, 0, s);
      ctx.closePath();
      if (p.img && p.img.complete && p.img.naturalWidth > 0) {
        ctx.clip();
        ctx.drawImage(p.img, -s * 1.6, -s * 1.3, s * 3.2, s * 2.6);
      } else {
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(
        -p.s,
        -p.s * 0.55 * Math.abs(Math.cos(p.rot * 2)) - 1,
        p.s * 2,
        p.s * 1.1 * Math.abs(Math.cos(p.rot * 2)) + 2
      );
      ctx.restore();
    }
  }

  ctx.globalAlpha = 1;
  if (parts.length) {
    requestAnimationFrame(tick);
  } else {
    running = false;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

export const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function burst(x, y, n = 60, power = 11, colors = COLORS) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = power * (0.3 + Math.random());
    add({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 4,
      g: 0.22,
      drag: 0.98,
      life: 120 + Math.random() * 60,
      fade: 40,
      s: 4 + Math.random() * 4,
      c: pick(colors),
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.4,
    });
  }
}

export function confettiCannon(x, y, angle = -Math.PI / 2, spread = Math.PI / 3) {
  for (let i = 0; i < 90; i++) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = 14 + Math.random() * 12;
    add({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 0.28,
      drag: 0.982,
      life: 160 + Math.random() * 70,
      fade: 50,
      s: 4 + Math.random() * 5,
      c: pick(COLORS),
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.5,
    });
  }
}

export function rain(n = 170) {
  for (let i = 0; i < n; i++) {
    add({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.9,
      vx: (Math.random() - 0.5) * 2,
      vy: 2 + Math.random() * 3,
      g: 0.025,
      drag: 0.995,
      life: 400,
      fade: 50,
      s: 4 + Math.random() * 5,
      c: pick(COLORS),
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.25,
    });
  }
}

export function firework(x, y) {
  fireworkSound();
  const c = pick(COLORS);
  const c2 = pick(COLORS);
  const n = 80;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
    const v = 2.5 + Math.random() * 5;
    const isSparkle = Math.random() > 0.65;

    add({
      round: !isSparkle,
      sparkle: isSparkle,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 0.05,
      drag: 0.975,
      life: 75 + Math.random() * 45,
      fade: 40,
      s: 1.6 + Math.random() * 2,
      c: i % 3 ? c : c2,
      rot: Math.random() * 6,
      spin: 0.1,
    });
  }
}

export function smoke(x, y) {
  for (let i = 0; i < 14; i++) {
    add({
      round: true,
      x: x + (Math.random() - 0.5) * 8,
      y,
      vx: (Math.random() - 0.5) * 0.7,
      vy: -0.9 - Math.random() * 1.3,
      g: -0.004,
      drag: 0.99,
      life: 65 + Math.random() * 35,
      fade: 60,
      s: 2.5 + Math.random() * 3.5,
      c: "#b9a9b3",
      rot: 0,
      spin: 0,
    });
  }
}

export function heartBurst(x, y, heartImg = null) {
  const hasImg = Boolean(heartImg && heartImg.complete && heartImg.naturalWidth > 0);
  for (let i = 0; i < 50; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 2.2 + Math.random() * 8.5;
    add({
      heart: true,
      img: hasImg ? heartImg : null,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 3.2,
      g: 0.09,
      drag: 0.98,
      life: 95 + Math.random() * 75,
      fade: 45,
      s: (hasImg ? 9 : 5) + Math.random() * (hasImg ? 9 : 8),
      c: pick(["#c8155b", "#f2542d", "#ff70a6", "#fff4e6", "#ffc22e"]),
      rot: Math.random() * 6,
      spin: 0.08,
    });
  }
}

export function centre(el) {
  if (!el) return [window.innerWidth / 2, window.innerHeight / 2];
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}
