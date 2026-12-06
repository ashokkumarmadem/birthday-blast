import { useState, useRef, useEffect, useCallback } from "react";
import { BIRTHDAY } from "../../config/birthdayData";
import { playSong, scratchSound, pop } from "../../utils/audio";
import { burst, centre } from "../../utils/fx";

export default function ScratchScene({ hidden, ref, customPrize, onComplete }) {
  const prize = customPrize || BIRTHDAY.prize;
  const [revealed, setRevealed] = useState(false);
  const canvasRef = useRef(null);
  const isPointerDownRef = useRef(false);
  const lastPosRef = useRef(null);
  const strokesRef = useRef(0);

  const revealPrize = useCallback(() => {
    if (revealed) return;
    setRevealed(true);
    if (canvasRef.current) {
      const [x, y] = centre(canvasRef.current);
      burst(x, y, 95, 13);
    }
    pop();
    playSong();
    onComplete?.();
  }, [revealed, onComplete]);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;

    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = r.width * dpr;
    canvas.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.globalCompositeOperation = "source-over";
    const g = ctx.createLinearGradient(0, 0, r.width, r.height);
    ["#b9bcc4", "#f0f2f7", "#a2a6b0", "#e8eaf0", "#adb1bc"].forEach((c, i) =>
      g.addColorStop(i / 4, c)
    );
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r.width, r.height);

    // Decorative holographic pattern
    ctx.save();
    ctx.translate(r.width / 2, r.height / 2);
    ctx.rotate(-0.2);
    ctx.fillStyle = "rgba(42, 12, 34, .14)";
    ctx.font = "400 16px Shrikhand, Georgia, serif";
    ctx.textAlign = "center";
    for (let y = -r.height; y < r.height; y += 30) {
      for (let x = -r.width; x < r.width; x += 170) {
        ctx.fillText("✨ Happy Birthday ✨", x + (Math.round(y / 30) % 2) * 80, y);
      }
    }
    ctx.restore();

    ctx.fillStyle = "#2a0c22";
    ctx.font = `700 ${Math.max(18, r.width * 0.055)}px Figtree, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🪙 Rub & Scratch Here", r.width / 2, r.height / 2);

    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 44;
  }, [revealed]);

  useEffect(() => {
    if (!hidden) {
      requestAnimationFrame(paintFoil);
    }

    const handleResize = () => {
      if (!hidden) paintFoil();
    };
    window.addEventListener("resize", handleResize);

    if (document.fonts) {
      document.fonts.ready.then(() => {
        if (!hidden) paintFoil();
      });
    }

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, [hidden, paintFoil]);

  const scratchedShare = () => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const { width: w, height: h } = canvas;
    const d = ctx.getImageData(0, 0, w, h).data;
    let clear = 0;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 97) {
      n++;
      if (d[i] === 0) clear++;
    }
    return clear / n;
  };

  const getPos = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const handlePointerDown = (e) => {
    if (revealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    isPointerDownRef.current = true;
    const p = getPos(e);
    lastPosRef.current = p;
    canvas.setPointerCapture(e.pointerId);

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.beginPath();
    ctx.arc(p[0], p[1], 22, 0, 7);
    ctx.fill();
    scratchSound();
  };

  const handlePointerMove = (e) => {
    if (!isPointerDownRef.current || !lastPosRef.current || revealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const p = getPos(e);

    ctx.beginPath();
    ctx.moveTo(lastPosRef.current[0], lastPosRef.current[1]);
    ctx.lineTo(p[0], p[1]);
    ctx.stroke();

    lastPosRef.current = p;
    strokesRef.current++;
    scratchSound();

    if (strokesRef.current % 12 === 0 && scratchedShare() > 0.48) {
      revealPrize();
    }
  };

  const handlePointerUp = () => {
    if (isPointerDownRef.current) {
      isPointerDownRef.current = false;
      lastPosRef.current = null;
      if (scratchedShare() > 0.48) {
        revealPrize();
      }
    }
  };

  return (
    <section ref={ref} className="scene" id="scratch" data-tone="tomato" hidden={hidden}>
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          Your real present
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Scratch it. Don't be gentle.
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          Rub the silver foil with your finger or mouse to claim your gift!
        </p>
      </div>

      <div className="stage">
        <div className="ticket" data-gesture="true">
          <p className="eyebrow">Birthday coupon</p>
          <h2 id="prize-title">{prize.title}</h2>
          <p id="prize-text">{prize.text}</p>
          <p className="fine">
            Valid for the bearer, forever. No expiry. No refunds.
          </p>
          <canvas
            ref={canvasRef}
            id="foil"
            className={revealed ? "gone" : ""}
            aria-hidden="true"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>

        {!revealed && (
          <button className="link-btn" id="foil-reveal" onClick={revealPrize}>
            Reveal instantly ✨
          </button>
        )}
      </div>
    </section>
  );
}
