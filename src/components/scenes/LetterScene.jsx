import { useState, useRef, useEffect } from "react";
import { DEFAULT_BIRTHDAY } from "../../config/birthdayData";
import { pop, tapChime, envelopeRustle, sparkleChime } from "../../utils/audio";
import { heartBurst, centre } from "../../utils/fx";

export default function LetterScene({ hidden, ref, customLetter, customFrom, onComplete }) {
  const [isOpening, setIsOpening] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const timerRef = useRef(null);
  const envRef = useRef(null);

  const letterLines = customLetter || DEFAULT_BIRTHDAY.letter;
  const fromName = customFrom || DEFAULT_BIRTHDAY.from;

  const handleOpenEnvelope = () => {
    if (isOpening || isOpen) return;
    setIsOpening(true);
    pop();
    tapChime();
    envelopeRustle();

    if (envRef.current) {
      const [x, y] = centre(envRef.current);
      heartBurst(x, y);
    }

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timerRef.current = setTimeout(() => {
      setIsOpen(true);
      sparkleChime();
      onComplete?.();
    }, isReduced ? 0 : 1050);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <section
      ref={ref}
      className={`scene ${isOpen ? "open" : ""}`}
      id="letter"
      data-tone="blush"
      hidden={hidden}
    >
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          One more thing
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Someone wrote this by hand.
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          Tap the wax seal to open your letter.
        </p>
      </div>

      <div className="stage">
        {!isOpen ? (
          <button
            ref={envRef}
            className={`env ${isOpening ? "opening" : ""}`}
            id="env"
            aria-label="Open the letter"
            onClick={handleOpenEnvelope}
          >
            <span className="env-back" />
            <span className="env-sheet" />
            <span className="env-pocket" />
            <span className="env-flap" />
            <span className="env-seal">
              <svg viewBox="0 0 24 24">
                <path d="M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z" />
              </svg>
            </span>
          </button>
        ) : (
          <div className="paper" id="paper" tabIndex={0}>
            {letterLines.map((line, i) => (
              <p key={i} style={{ "--i": i }}>
                {line}
              </p>
            ))}
            <p
              className="sign"
              style={{ "--i": letterLines.length }}
            >
              With all my love, {fromName}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
