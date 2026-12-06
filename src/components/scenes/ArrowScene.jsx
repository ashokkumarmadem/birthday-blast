import { useState, useRef, useEffect } from "react";
import { BIRTHDAY } from "../../config/birthdayData";
import { puff, pop, chime } from "../../utils/audio";
import { heartBurst, centre } from "../../utils/fx";

const STRING_REST = 165;
const STRING_DRAWN = 118;
const ARROW_LEN = 140;
const ARROW_Y = 135;

export default function ArrowScene({ hidden, ref, onComplete }) {
  const [hasHit, setHasHit] = useState(false);
  const [isCheering, setIsCheering] = useState(false);

  const bowstringRef = useRef(null);
  const pullArmRef = useRef(null);
  const pullHandRef = useRef(null);
  const arrowRef = useRef(null);
  const loveRef = useRef(null);
  const boyRef = useRef(null);

  const shootingRef = useRef(false);
  const shotRunRef = useRef(0);

  const tween = (ms, step, then) => {
    const run = shotRunRef.current;
    const t0 = performance.now();
    requestAnimationFrame(function frame(now) {
      if (run !== shotRunRef.current) return;
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      step(t);
      if (t < 1) {
        requestAnimationFrame(frame);
      } else if (then) {
        then();
      }
    });
  };

  const setString = (x) => {
    bowstringRef.current?.setAttribute("points", `165,75 ${x},${ARROW_Y} 165,195`);
  };

  const setHand = (x) => {
    const k = Math.min(1, (STRING_REST - x) / (STRING_REST - STRING_DRAWN));
    pullArmRef.current?.setAttribute(
      "d",
      `M98 150Q${130 - k * 70} ${165 - k * 52} ${x} ${ARROW_Y}`
    );
    pullHandRef.current?.setAttribute("cx", x);
  };

  const setArrow = (tipX, tipY, angle = 0) => {
    arrowRef.current?.setAttribute(
      "transform",
      `translate(${tipX} ${tipY}) rotate(${angle})`
    );
  };

  const restBow = () => {
    setString(STRING_REST);
    setHand(STRING_REST);
    setArrow(STRING_REST + ARROW_LEN, ARROW_Y);
  };

  useEffect(() => {
    restBow();
    return () => {
      shotRunRef.current++;
    };
  }, []);

  const heartHit = () => {
    shootingRef.current = false;
    if (loveRef.current) {
      const [x, y] = centre(loveRef.current);
      heartBurst(x, y);
      loveRef.current.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.32)" },
          { transform: "scale(.92)" },
          { transform: "scale(1)" },
        ],
        { duration: 520 }
      );
    }

    pop();
    chime(784, null, 1.2, 0.25);

    setIsCheering(false);
    requestAnimationFrame(() => {
      setIsCheering(true);
    });

    tween(320, (t) =>
      setHand(STRING_DRAWN + (STRING_REST - STRING_DRAWN) * t)
    );

    setHasHit(true);
    onComplete?.();
  };

  const release = () => {
    puff();
    tween(90, (t) =>
      setString(STRING_DRAWN + (STRING_REST - STRING_DRAWN) * t)
    );
    const x0 = STRING_DRAWN + ARROW_LEN;
    const x1 = 455;
    const y1 = 112;
    const lift = 8;

    tween(
      400,
      (t) => {
        const x = x0 + (x1 - x0) * t;
        const y = ARROW_Y + (y1 - ARROW_Y) * t - lift * 4 * t * (1 - t);
        const slope = y1 - ARROW_Y - lift * 4 * (1 - 2 * t);
        setArrow(x, y, (Math.atan2(slope, x1 - x0) * 180) / Math.PI);
      },
      heartHit
    );
  };

  const shoot = () => {
    if (shootingRef.current) return;
    shootingRef.current = true;
    restBow();

    const pull = (t) =>
      STRING_REST + (STRING_DRAWN - STRING_REST) * (1 - (1 - t) * (1 - t));

    tween(
      450,
      (t) => {
        const x = pull(t);
        setString(x);
        setHand(x);
        setArrow(x + ARROW_LEN, ARROW_Y);
      },
      release
    );
  };

  return (
    <section ref={ref} className="scene" id="arrow" data-tone="sky" hidden={hidden}>
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          He never misses
        </p>
        <h1 className="rise" style={{ "--i": 1 }} id="arrow-title" tabIndex={-1}>
          {hasHit ? BIRTHDAY.arrow.hit : BIRTHDAY.arrow.title}
        </h1>
        <p className="lede rise" style={{ "--i": 2 }} id="arrow-sub">
          {hasHit ? BIRTHDAY.arrow.line : "Tap him to let the arrow fly."}
        </p>
      </div>

      <div className="stage" data-gesture="true">
        <button
          className="shot"
          id="shot"
          aria-label={hasHit ? "Shoot the arrow again" : "Shoot the arrow at the heart"}
          onClick={shoot}
        >
          <svg
            viewBox="0 30 480 260"
            preserveAspectRatio="xMidYMax meet"
            aria-hidden="true"
          >
            <g className="cloud" fill="#fff4e6">
              <ellipse cx="240" cy="66" rx="34" ry="13" />
              <ellipse cx="222" cy="58" rx="15" ry="13" />
              <ellipse cx="252" cy="54" rx="19" ry="16" />
            </g>
            <path
              d="M-2000 291V262H-60Q110 240 250 260T540 256H2500V291z"
              fill="#8ad64f"
            />
            <g ref={boyRef} className={`boy ${isCheering ? "cheer" : ""}`} id="boy">
              <path
                d="M92 205L68 262M102 205L122 262"
                stroke="#a9673f"
                strokeWidth="13"
                strokeLinecap="round"
                fill="none"
              />
              <ellipse cx="62" cy="268" rx="17" ry="8" fill="#fff4e6" />
              <ellipse cx="130" cy="268" rx="17" ry="8" fill="#fff4e6" />
              <rect x="72" y="190" width="50" height="30" rx="7" fill="#2a0c22" />
              <rect x="72" y="132" width="50" height="68" rx="15" fill="#ffc22e" />
              <path
                d="M73 158h48M73 176h48"
                stroke="#f2542d"
                strokeWidth="7"
              />
              <circle cx="98" cy="100" r="28" fill="#b9784f" />
              <circle cx="82" cy="105" r="6" fill="#a9673f" />
              <path
                d="M69 103C60 62 128 56 127 92C112 89 102 83 94 84C90 92 80 96 77 98C74 100 72 102 69 103z"
                fill="#2a0c22"
              />
              <circle cx="113" cy="101" r="3.5" fill="#2a0c22" />
              <path
                d="M107 92q7-4 13-1"
                stroke="#2a0c22"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M104 113q9 8 17 0"
                stroke="#2a0c22"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M165 75Q215 135 165 195"
                stroke="#7a3b1e"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
              <polyline
                ref={bowstringRef}
                id="bowstring"
                stroke="#fff4e6"
                strokeWidth="2"
                fill="none"
              />
            </g>
            <g ref={arrowRef} id="the-arrow">
              <path d="M-140 0H-10" stroke="#7a3b1e" strokeWidth="4" />
              <path d="M0 0L-16-8V8z" fill="#2a0c22" />
              <path
                d="M-140 0l-12-8h16l12 8l-12 8h-16z"
                fill="#c8155b"
              />
            </g>
            <g id="arms">
              <path
                d="M108 148L188 135"
                stroke="#b9784f"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <circle cx="188" cy="135" r="8" fill="#a9673f" />
              <path
                ref={pullArmRef}
                id="pull-arm"
                stroke="#b9784f"
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
              />
              <circle
                ref={pullHandRef}
                id="pull-hand"
                cy="135"
                r="7.5"
                fill="#a9673f"
              />
            </g>
            <g transform="translate(50 0)">
              <g ref={loveRef} className="love" id="love">
                <path
                  d="M335 168C272 126 283 72 314 72C328 72 335 84 335 94C335 84 342 72 356 72C387 72 398 126 335 168z"
                  fill="#c8155b"
                />
                <path
                  d="M306 88C298 94 298 108 304 116"
                  stroke="#fff4e6"
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                  opacity=".7"
                />
              </g>
            </g>
          </svg>
        </button>
      </div>
    </section>
  );
}
