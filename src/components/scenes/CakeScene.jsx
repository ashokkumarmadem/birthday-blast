import { useState, useRef, useEffect, useCallback } from "react";
import { DEFAULT_BIRTHDAY, calculateBirthdayStats } from "../../config/birthdayData";
import {
  normalizeUsername,
  isValidUsername,
  uploadWishPhoto,
} from "../../utils/bookApi";
import { puff, playSong, ignite, shutter, tapChime } from "../../utils/audio";
import { smoke, rain, centre, burst, firework } from "../../utils/fx";

const CANDLE_X = [116, 148, 180, 212, 244];
const CANDLE_COL = ["#4cc9f0", "#fff4e6", "#ffc22e", "#fff4e6", "#4cc9f0"];
const SWAY = [-1, -0.6, 0.3, 0.7, 1]; // which way each flame bends in the wind
const GUSTS = [8, 19, 31, 42, 50, 58, 69, 81, 92];
const LIGHT_GAP_MS = 420;

// Rounded-bottom teardrop: base centre (x, y), half-width w, height h.
const drop = (x, y, w, h) =>
  `M${x} ${y}C${x - w * 1.1} ${y} ${x - w * 0.8} ${y - h * 0.5} ${x} ${y - h}C${x + w * 0.8} ${y - h * 0.5} ${x + w * 1.1} ${y} ${x} ${y}Z`;

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export default function CakeScene({
  hidden,
  ref,
  username = "superstar",
  birthdayData = DEFAULT_BIRTHDAY,
  onComplete,
  onToneChange,
  onOpenWishRoute,
}) {
  const activeUsername = normalizeUsername(username || birthdayData?.username) || "superstar";
  // idle -> asking -> lighting -> lit -> done
  const [phase, setPhase] = useState("idle");
  const [litCount, setLitCount] = useState(0);
  const [blownCandles, setBlownCandles] = useState([]);
  const [hasCam, setHasCam] = useState(false);
  const [hasMic, setHasMic] = useState(false);
  const [notice, setNotice] = useState("");
  const [weakBlowHint, setWeakBlowHint] = useState(false);
  const [camState, setCamState] = useState("prompt"); // prompt | asking | on | denied
  const camTokenRef = useRef(0);
  const [photo, setPhoto] = useState(null);
  const [flash, setFlash] = useState(false);
  const [wishSaveStatus, setWishSaveStatus] = useState(""); // "" | "saving" | "saved" | "error"
  const [wishSharePath, setWishSharePath] = useState("");
  const [copiedWishLink, setCopiedWishLink] = useState(false);

  const candleRefs = useRef([]);
  const stageRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const micRef = useRef(null); // { ctx, analyser }
  const rafRef = useRef(0);
  const timersRef = useRef([]);
  const blownRef = useRef([]);
  const blowingAllRef = useRef(false);
  const weakHintUntilRef = useRef(0);
  const weakHintStateRef = useRef(false);
  const windRef = useRef(0);
  const gustRef = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const isLit = phase === "done";
  const flamesLeft = litCount - blownCandles.length;

  const later = (fn, ms) => timersRef.current.push(setTimeout(fn, ms));

  const stopMedia = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    micRef.current?.ctx.close().catch(() => {});
    micRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  /* ---------- after the last flame ---------- */
  const takePhoto = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const w = 600, ph = Math.round((w * v.videoHeight) / v.videoWidth);
    const pad = 24, foot = 92;
    const c = document.createElement("canvas");
    c.width = w + pad * 2;
    c.height = ph + pad + foot;
    const g = c.getContext("2d");
    g.fillStyle = "#fffaf2";
    g.fillRect(0, 0, c.width, c.height);
    g.save();
    g.translate(pad + w, pad);
    g.scale(-1, 1); // match the mirrored preview
    g.drawImage(v, 0, 0, w, ph);
    g.restore();
    g.fillStyle = "#c8155b";
    g.font = "40px Kalam, 'Segoe Print', cursive";
    g.textAlign = "center";
    g.fillText(`Wish made, ${birthdayData.name}!`, c.width / 2, ph + pad + 56);
    return {
      dataUrl: c.toDataURL("image/jpeg", 0.9),
      toBlob: () =>
        new Promise((resolve) =>
          c.toBlob((blob) => resolve(blob), "image/jpeg", 0.9)
        ),
    };
  };

  const persistWishSnapshot = async (shot) => {
    if (!shot || !isValidUsername(activeUsername)) return;
    setWishSaveStatus("saving");
    try {
      const blob = await shot.toBlob();
      if (!blob) throw new Error("Could not encode snapshot");
      const res = await uploadWishPhoto(
        activeUsername,
        blob,
        `Wish made, ${birthdayData.name}!`
      );
      if (res?.sharePath) {
        setWishSharePath(res.sharePath);
      }
      setWishSaveStatus("saved");
    } catch {
      setWishSaveStatus("error");
    }
  };

  const celebrate = () => {
    if (phaseRef.current === "done") return;
    setPhase("done");
    weakHintStateRef.current = false;
    setWeakBlowHint(false);
    cancelAnimationFrame(rafRef.current);
    windRef.current = 0;
    stageRef.current?.style.setProperty("--wind", 0);

    const shot = takePhoto();
    if (shot) {
      shutter();
      setFlash(true);
      setPhoto(shot.dataUrl);
      later(() => setFlash(false), 700);
      persistWishSnapshot(shot);
    }
    stopMedia();

    later(() => {
      onToneChange?.("marigold");
      rain();
      playSong();
      onComplete?.();
    }, 500);
    CANDLE_X.forEach((_, i) =>
      later(() => {
        const el = candleRefs.current[i];
        if (!el) return;
        const [x, y] = centre(el);
        firework(x, y - 60 - Math.random() * 80);
      }, 900 + i * 260)
    );
  };

  /* ---------- blowing a candle out ---------- */
  const blow = (index) => {
    if (blownRef.current.includes(index)) return;
    const el = candleRefs.current[index];
    if (el) {
      const stick = el.querySelector(".stick");
      const [x] = centre(el);
      const y = stick ? stick.getBoundingClientRect().top : centre(el)[1];
      smoke(x, y - 8);
      later(() => smoke(x, y - 10), 180);
    }
    puff();
    blownRef.current = [...blownRef.current, index];
    setBlownCandles(blownRef.current);
    if (blownRef.current.length === CANDLE_X.length) later(celebrate, 900);
  };

  const blowAll = () => {
    if (blowingAllRef.current) return;
    const left = CANDLE_X.map((_, i) => i).filter((i) => !blownRef.current.includes(i));
    if (!left.length) return;
    blowingAllRef.current = true;
    gustRef.current = 1;
    left.forEach((idx, n) => later(() => blow(idx), n * 90));
  };

  /* ---------- wind + microphone loop ---------- */
  const runLoop = () => {
    const mic = micRef.current;
    const td = mic && new Float32Array(mic.analyser.fftSize);
    const fd = mic && new Float32Array(mic.analyser.frequencyBinCount);
    const binHz = mic ? mic.ctx.sampleRate / mic.analyser.fftSize : 0;
    const startedAt = performance.now();
    let floor = 0.01, samples = 0, power = 0, last = startedAt;

    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let level = 0;

      if (mic) {
        mic.analyser.getFloatTimeDomainData(td);
        let sum = 0, peakAmp = 0;
        for (let i = 0; i < td.length; i++) {
          const v = td[i];
          sum += v * v;
          const a = Math.abs(v);
          if (a > peakAmp) peakAmp = a;
        }
        const rms = Math.sqrt(sum / td.length);
        const crest = peakAmp / (rms + 1e-12); // Sharp clicks/claps have high crest factor (> 6)

        mic.analyser.getFloatFrequencyData(fd);
        let logSum = 0, linSum = 0, maxMidBin = 0, n = 0;
        let infraBass = 0, voiceMid = 0, low = 0, total = 0;
        for (let i = 1; i < fd.length; i++) {
          const p = Math.pow(10, fd[i] / 10);
          const hz = i * binHz;
          total += p;
          if (hz < 120) infraBass += p;
          if (hz < 350) low += p;
          if (hz >= 250 && hz <= 2500) {
            voiceMid += p;
            if (p > maxMidBin) maxMidBin = p;
          }
          if (hz >= 200 && hz <= 3000) {
            logSum += Math.log(p + 1e-12);
            linSum += p;
            n++;
          }
        }
        const meanMid = n ? linSum / n : 0;
        const flatness = meanMid ? Math.exp(logSum / n) / (meanMid + 1e-12) : 0;
        const peakToAvg = meanMid ? maxMidBin / (meanMid + 1e-12) : 99;
        const lowShare = low / (total + 1e-12);
        const infraDominance = infraBass / (voiceMid + 1e-12);

        // Learn the room's background noise for the first ~0.7s, then keep tracking it slowly.
        if (now - startedAt < 700) { floor = (floor * samples + rms) / (samples + 1); samples++; }
        else if (rms < floor * 1.8) floor = floor * 0.995 + rms * 0.005;

        const threshold = Math.max(0.015, floor * 2.4);
        const softThreshold = Math.max(0.007, floor * 1.35);

        // Strict blow-only check (rejects speech, singing, music, and sharp taps/claps)
        // tuned so a steady medium blow extinguishes all candles cleanly:
        const isWindBuffet = infraDominance > 2.6 && lowShare > 0.70 && crest < 6.5;
        const isBreathTurbulence = flatness > 0.16 && peakToAvg < 11 && lowShare > 0.45 && crest < 5.5;
        const isBlow = isWindBuffet || isBreathTurbulence;

        if (isBlow && rms > threshold && now - startedAt > 700) {
          level = clamp01((rms - threshold) / (threshold * 1.8) + 0.45);
        } else if (
          isBlow &&
          rms > softThreshold &&
          now - startedAt > 700 &&
          phaseRef.current === "lit" &&
          !blowingAllRef.current
        ) {
          weakHintUntilRef.current = now + 2600;
        }
      }

      const showWeak =
        phaseRef.current === "lit" &&
        !blowingAllRef.current &&
        now < weakHintUntilRef.current;
      if (showWeak !== weakHintStateRef.current) {
        weakHintStateRef.current = showWeak;
        setWeakBlowHint(showWeak);
      }

      gustRef.current = Math.max(0, gustRef.current - dt * 1.6);
      const target = Math.max(level, gustRef.current);
      windRef.current += (target - windRef.current) * (target > windRef.current ? 0.4 : 0.08);
      const wind = windRef.current < 0.01 ? 0 : windRef.current;
      const st = stageRef.current;
      if (st) {
        st.style.setProperty("--wind", wind.toFixed(3));
        st.classList.toggle("is-blowing", wind > 0.2);
      }

      if (level > 0 && phaseRef.current === "lit") {
        power += level * dt;
        if (power > 0.11) { power = 0; blowAll(); }
      } else {
        if (power > 0.03 && power < 0.11 && phaseRef.current === "lit" && !blowingAllRef.current) {
          weakHintUntilRef.current = now + 2600;
        }
        power = Math.max(0, power - dt * 1.2);
      }

      if (phaseRef.current === "lit" || phaseRef.current === "lighting") rafRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  };

  /* ---------- camera + mic (optional, auto-starts if permissions are already granted) ---------- */
  const enableCam = async ({ allowVideo = true, allowAudio = true } = {}) => {
    if (camState === "asking" || camState === "on") return;
    const token = ++camTokenRef.current;
    setCamState("asking");
    let stream = null;
    const audio = allowAudio
      ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      : false;
    const md = navigator.mediaDevices;
    if (md?.getUserMedia) {
      if (allowVideo) {
        try {
          stream = await md.getUserMedia({
            video: { facingMode: "user", width: { ideal: 640 } },
            audio,
          });
        } catch {
          if (allowAudio) {
            try { stream = await md.getUserMedia({ audio }); } catch { stream = null; }
          }
        }
      } else if (allowAudio) {
        try { stream = await md.getUserMedia({ audio }); } catch { stream = null; }
      }
    }
    // The scene was left or the wish finished while the permission prompt was open.
    if (token !== camTokenRef.current || phaseRef.current === "done") { stream?.getTracks().forEach((t) => t.stop()); return; }

    const cam = !!stream?.getVideoTracks().length;
    let mic = !!stream?.getAudioTracks().length;
    if (mic) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = new AC();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.3;
        ctx.createMediaStreamSource(stream).connect(analyser);
        if (ctx.state === "suspended") await ctx.resume();
        micRef.current = { ctx, analyser };
      } catch {
        mic = false;
      }
    }
    if (!stream) {
      try { localStorage.removeItem("birthday_media_granted"); } catch {}
      setNotice(window.isSecureContext
        ? "Camera access was blocked. Tap the flames to blow them out."
        : "The camera needs an https link. Tap the flames to blow them out.");
      setCamState("denied");
      return;
    }
    try { localStorage.setItem("birthday_media_granted", "1"); } catch {}
    streamRef.current = stream;
    setHasCam(cam);
    setHasMic(mic);
    setNotice(mic ? "" : "No microphone, so tap the flames to blow them out.");
    setCamState("on");
    runLoop(); // restart so the loop picks up the microphone
  };

  // If camera or microphone permissions were already granted earlier, connect automatically without asking again
  useEffect(() => {
    if (hidden || phase === "done" || camState !== "prompt") return;
    let cancelled = false;

    const autoConnectIfGranted = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const [camPerm, micPerm] = await Promise.all([
          navigator.permissions?.query({ name: "camera" }).catch(() => null),
          navigator.permissions?.query({ name: "microphone" }).catch(() => null),
        ]);
        if (cancelled) return;

        let camGranted = camPerm?.state === "granted";
        let micGranted = micPerm?.state === "granted";

        if (!camGranted && !micGranted) {
          const remembered = localStorage.getItem("birthday_media_granted") === "1";
          if (remembered && navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
            if (cancelled) return;
            camGranted = devices.some((d) => d.kind === "videoinput" && Boolean(d.label));
            micGranted = devices.some((d) => d.kind === "audioinput" && Boolean(d.label));
          }
        }

        if (camGranted || micGranted) {
          enableCam({ allowVideo: camGranted, allowAudio: micGranted });
        }
      } catch {
        // Ignore Permissions API errors and let user click Allow camera manually
      }
    };

    autoConnectIfGranted();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden, phase, camState]);

  // Light the candles as soon as the scene opens.
  useEffect(() => {
    if (hidden || phaseRef.current !== "idle") return;
    phaseRef.current = "lighting";
    setPhase("lighting");
    const ids = CANDLE_X.map((_, i) =>
      setTimeout(() => {
        setLitCount(i + 1);
        ignite();
        const el = candleRefs.current[i];
        if (el) {
          const [x] = centre(el);
          const y = el.querySelector(".stick").getBoundingClientRect().top;
          burst(x, y - 10, 10, 3, ["#ffd25e", "#fff1b8", "#ff8a3d"]);
        }
      }, 450 + i * LIGHT_GAP_MS)
    );
    ids.push(setTimeout(() => setPhase("lit"), 450 + CANDLE_X.length * LIGHT_GAP_MS));
    return () => {
      ids.forEach(clearTimeout);
      if (phaseRef.current === "lighting") {
        phaseRef.current = "idle";
        setPhase("idle");
        setLitCount(0);
      }
    };
  }, [hidden]);

  useEffect(() => {
    if (phase === "lighting") runLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (hasCam && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play?.().catch(() => {});
    }
  }, [hasCam, camState]);

  // Leaving the scene turns the camera off and puts the cake back to unlit (unless the wish is done).
  useEffect(() => {
    if (!hidden) return;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    camTokenRef.current++;
    stopMedia();
    if (phaseRef.current !== "done") {
      phaseRef.current = "idle";
      setPhase("idle");
      setLitCount(0);
      blownRef.current = [];
      blowingAllRef.current = false;
      weakHintUntilRef.current = 0;
      weakHintStateRef.current = false;
      setWeakBlowHint(false);
      setBlownCandles([]);
      setHasCam(false);
      setHasMic(false);
      setCamState("prompt");
      setNotice("");
    }
  }, [hidden, stopMedia]);

  useEffect(() => () => { timersRef.current.forEach(clearTimeout); stopMedia(); }, [stopMedia]);

  const handleSvgClick = (e) => {
    if (phase !== "lit" && phase !== "lighting") return;
    const lit = CANDLE_X.map((_, i) => i).filter((i) => i < litCount && !blownRef.current.includes(i));
    if (!lit.length) return;
    const target = e.target.closest(".candle");
    let idx = target ? parseInt(target.getAttribute("data-i"), 10) : NaN;
    if (!lit.includes(idx)) {
      idx = lit.reduce((best, i) => {
        const el = candleRefs.current[i];
        const d = el ? Math.abs(centre(el)[0] - e.clientX) : Infinity;
        return d < best.d ? { i, d } : best;
      }, { i: lit[0], d: Infinity }).i;
    }
    gustRef.current = 1;
    later(() => blow(idx), 160);
  };

  const bdayStats = calculateBirthdayStats(birthdayData.birthDate);
  const displayAge = bdayStats ? bdayStats.age : birthdayData.age;

  const subtitle = isLit
    ? bdayStats
      ? bdayStats.isBirthdayToday
        ? `Happy Birthday (${bdayStats.formattedDate})! That's ${bdayStats.daysLived.toLocaleString()} amazing days of you today 🎂✨`
        : `That's ${bdayStats.daysLived.toLocaleString()} days of you so far (next birthday in ${bdayStats.daysUntilNext} day${bdayStats.daysUntilNext === 1 ? "" : "s"}) ✨`
      : displayAge == null
      ? "The world got better the day you showed up."
      : `That's about ${Math.round(displayAge * 365.25).toLocaleString()} days of you so far.`
    : phase !== "lit"
    ? "Lighting the candles…"
    : flamesLeft === 0
    ? "Hold on to that wish."
    : hasMic
    ? "Blow the candles gently into your mic!"
    : camState === "prompt" || camState === "asking"
    ? "Make a wish and blow the candles — tap the flames, or allow camera & mic."
    : "Blow the candles by tapping the flames.";

  const eyebrow = isLit
    ? displayAge == null ? "Lights on" : `${displayAge} trips around the sun`
    : "Close your eyes first";

  const greetingText = `Happy Birthday, ${birthdayData.name}!`;
  let letterIndex = 0;

  return (
    <section
      ref={ref}
      className={`scene ${isLit ? "is-lit" : ""}`}
      id="cake"
      data-tone={isLit ? "marigold" : "dark"}
      hidden={hidden}
    >
      <div className="lights" />
      <div className="copy">
        <p className="eyebrow" id="cake-eyebrow">{eyebrow}</p>
        <h1 id="cake-title" tabIndex={-1}>
          {isLit ? (
            <span aria-label={greetingText}>
              {greetingText.split(" ").map((word, wIdx, arr) => (
                <span key={wIdx} aria-hidden="true">
                  <span className="bounce-w">
                    {Array.from(word).map((char, cIdx) => (
                      <span key={cIdx} className="bounce-l" style={{ "--i": letterIndex++ }}>{char}</span>
                    ))}
                  </span>
                  {wIdx < arr.length - 1 ? " " : ""}
                </span>
              ))}
            </span>
          ) : (
            "Blow the candles!"
          )}
        </h1>
        <p className="lede" id="cake-sub" aria-live="polite">{subtitle}</p>
      </div>

      <div className="stage cake-stage" ref={stageRef}>
        <div className="cake-wrap" data-gesture="true">
          <div className="cake-glow" style={{ "--glow": flamesLeft / CANDLE_X.length }} />
          <div className="wind" aria-hidden="true">
            {GUSTS.map((left, i) => (
              <span key={i} style={{ left: `${left}%`, "--d": `${(i * 0.137) % 0.6}s` }} />
            ))}
          </div>
          <svg
            className="cake-svg"
            viewBox="0 0 360 340"
            role="group"
            aria-label="Birthday cake with candles"
            onClick={handleSvgClick}
          >
            <defs>
              <radialGradient id="fl-outer" cx="50%" cy="80%" r="70%" fx="50%" fy="88%">
                <stop offset="0" stopColor="#fffbe8" />
                <stop offset=".22" stopColor="#ffe48f" />
                <stop offset=".5" stopColor="#ffab38" />
                <stop offset=".78" stopColor="#ff6a1f" stopOpacity=".9" />
                <stop offset="1" stopColor="#ff3d00" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="fl-core" cx="50%" cy="78%" r="60%">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset=".55" stopColor="#fff7d6" />
                <stop offset="1" stopColor="#ffe9a0" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="fl-blue" cx="50%" cy="60%" r="55%">
                <stop offset="0" stopColor="#7aa2ff" stopOpacity=".95" />
                <stop offset=".6" stopColor="#3b63e0" stopOpacity=".55" />
                <stop offset="1" stopColor="#3b63e0" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="fl-halo">
                <stop offset="0" stopColor="#ffcf6b" stopOpacity=".7" />
                <stop offset=".45" stopColor="#ff9d2e" stopOpacity=".22" />
                <stop offset="1" stopColor="#ff9d2e" stopOpacity="0" />
              </radialGradient>
              <filter id="fl-fx" x="-80%" y="-40%" width="260%" height="170%">
                <feTurbulence type="fractalNoise" baseFrequency="0.04 0.11" numOctaves="2" seed="4" result="noise">
                  <animate attributeName="baseFrequency" dur="1.8s" values="0.04 0.11;0.05 0.15;0.04 0.11" repeatCount="indefinite" />
                </feTurbulence>
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="5" xChannelSelector="R" yChannelSelector="G" />
                <feGaussianBlur stdDeviation="0.5" />
              </filter>
            </defs>

            <ellipse cx="180" cy="308" rx="168" ry="20" fill="#fff4e6" />
            <rect x="50" y="206" width="260" height="100" rx="14" fill="#c8155b" />
            <path
              d="M50 218a12 12 0 0 1 12-12h236a12 12 0 0 1 12 12v18c0 16-26 16-26 0v-4c0-22-30-22-30 0v22c0 18-30 18-30 0v-26c0-14-26-14-26 0v10c0 18-32 18-32 0v-14c0-14-28-14-28 0v28c0 18-30 18-30 0v-30c0-12-26-12-26 0v6c0 18-32 18-32 0z"
              fill="#fff4e6"
            />
            <rect x="96" y="126" width="168" height="84" rx="12" fill="#00858f" />
            <path
              d="M96 138a12 12 0 0 1 12-12h144a12 12 0 0 1 12 12v12c0 14-24 14-24 0c0-14-24-14-24 0v14c0 14-26 14-26 0v-14c0-12-22-12-22 0v6c0 14-24 14-24 0c0-12-24-12-24 0v6c0 14-24 14-24 0z"
              fill="#ffd25e"
            />
            <g strokeWidth="5" strokeLinecap="round">
              <path d="M74 280l8-5" stroke="#ffc22e" />
              <path d="M108 290l7 5" stroke="#4cc9f0" />
              <path d="M272 284l8 4" stroke="#ffc22e" />
              <path d="M246 292l6-6" stroke="#4cc9f0" />
              <path d="M122 192l6 5" stroke="#fff4e6" />
              <path d="M236 190l6-5" stroke="#fff4e6" />
              <path d="M180 196l8 0" stroke="#ffc22e" />
            </g>
            <text x="180" y="292" textAnchor="middle" fontFamily="Shrikhand, Georgia, serif" fontSize="38" fill="#ffc22e">
              {displayAge ?? ""}
            </text>

            <g id="candles">
              {CANDLE_X.map((x, i) => {
                const isOut = blownCandles.includes(i);
                const isOn = i < litCount && !isOut;
                const origin = { transformOrigin: `${x}px 70px` };
                return (
                  <g
                    key={i}
                    ref={(el) => (candleRefs.current[i] = el)}
                    className={`candle ${isOn ? "lit" : ""} ${isOut ? "out" : ""}`}
                    data-i={i}
                    role="button"
                    tabIndex={isOn ? 0 : -1}
                    aria-label={isOn ? `Blow out candle ${i + 1}` : `Candle ${i + 1}`}
                    style={{ "--i": i, "--sway": SWAY[i] }}
                    onKeyDown={(e) => {
                      if (isOn && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); gustRef.current = 1; blow(i); }
                    }}
                  >
                    <rect x={x - 16} y="20" width="32" height="110" fill="transparent" />
                    <rect className="stick" x={x - 6} y="74" width="12" height="54" rx="3" fill={CANDLE_COL[i]} />
                    <path d={`M${x - 6} 77h12M${x - 6} 92h12M${x - 6} 107h12`} stroke="rgba(0,0,0,.08)" strokeWidth="3" />
                    <path d={`M${x} 74v-8`} stroke="#3a2430" strokeWidth="2.5" strokeLinecap="round" />
                    <circle className="ember" cx={x} cy="66.5" r="2" fill="#ff5a1f" />
                    <g className="flame-wrap" style={origin}>
                      <circle className="halo" cx={x} cy="50" r="30" fill="url(#fl-halo)" style={{ transformOrigin: `${x}px 50px` }} />
                      <g className="flame-lean" style={origin}>
                        <g className="flame" style={origin} filter="url(#fl-fx)">
                          <path d={drop(x, 71, 9, 42)} fill="url(#fl-outer)" />
                          <ellipse cx={x} cy="66" rx="4.2" ry="6.5" fill="url(#fl-blue)" />
                          <path d={drop(x, 68, 4.6, 22)} fill="url(#fl-core)" />
                        </g>
                      </g>
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {phase === "lit" && flamesLeft > 0 && (
          <p className="cake-blow-cue" aria-live="polite">
            {weakBlowHint
              ? "💨 Blow is a little low — try blowing a bit stronger!"
              : "💨 Blow the candles!"}
          </p>
        )}

        <div className="cam-slot">
          {photo ? (
            <figure className="polaroid">
              <img src={photo} alt={`Photo of the wish for ${birthdayData.name}`} />
              <figcaption>
                <div className="polaroid-links">
                  <a href={photo} download="birthday-wish.jpg">Save the photo</a>
                  {wishSaveStatus === "saving" && (
                    <span className="polaroid-status">Saving...</span>
                  )}
                  {wishSharePath && (
                    <>
                      <button
                        type="button"
                        className="polaroid-mini-btn"
                        onClick={() => {
                          tapChime();
                          onOpenWishRoute?.(wishSharePath);
                        }}
                      >
                        📸 View All
                      </button>
                      <button
                        type="button"
                        className="polaroid-mini-btn"
                        onClick={() => {
                          tapChime();
                          const fullUrl = `${window.location.origin}${wishSharePath}`;
                          navigator.clipboard.writeText(fullUrl).then(() => {
                            setCopiedWishLink(true);
                            setTimeout(() => setCopiedWishLink(false), 2500);
                          });
                        }}
                      >
                        {copiedWishLink ? "✓ Link Copied" : "🔗 Share Route"}
                      </button>
                    </>
                  )}
                </div>
              </figcaption>
            </figure>
          ) : isLit ? null : camState === "prompt" || camState === "asking" ? (
            <div className="cam-ask" role="note">
              <svg className="cam-ask-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h9A2.5 2.5 0 0 1 17 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 3 16.5z" />
                <path d="m17 10 4-2.5v9L17 14" />
              </svg>
              <p className="cam-ask-text">
                <strong>Give camera access to see the real-time effect</strong>
                <span>See yourself live and blow the candles out with your breath</span>
              </p>
              <button className="cam-ask-btn" onClick={() => enableCam()} disabled={camState === "asking"}>
                {camState === "asking" ? "Waiting…" : "Allow camera"}
              </button>
            </div>
          ) : hasCam ? (
            <div className="cam-card">
              <video ref={videoRef} autoPlay muted playsInline />
              <span className="cam-live">LIVE</span>
              {hasMic && <span className="breath" aria-hidden="true"><i /></span>}
            </div>
          ) : (
            notice || hasMic ? (
              <div className="cam-note">
                {notice || "Camera is off. Blow into the mic."}
                {hasMic && <span className="breath" aria-hidden="true"><i /></span>}
              </div>
            ) : null
          )}
        </div>
      </div>
      {flash && <div className="cam-flash" aria-hidden="true" />}
    </section>
  );
}
