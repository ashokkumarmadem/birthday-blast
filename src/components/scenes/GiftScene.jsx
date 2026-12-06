import { useState, useRef } from "react";
import { DEFAULT_BIRTHDAY } from "../../config/birthdayData";
import { pop, tapChime, giftShake, sparkleChime } from "../../utils/audio";
import { burst, rain, centre } from "../../utils/fx";

const BALLOON_COL = ["#ffc22e", "#4cc9f0", "#fff4e6", "#ff8a5c", "#3ddbc5", "#ffd25e", "#ff70a6"];

export default function GiftScene({ hidden, ref, customWishes, onComplete }) {
  const [giftTaps, setGiftTaps] = useState(0);
  const [poppedBalloons, setPoppedBalloons] = useState([]);
  const boxRef = useRef(null);

  const isOpen = giftTaps >= 3;
  const wishes = customWishes || DEFAULT_BIRTHDAY.wishes;
  const poppedCount = poppedBalloons.length;
  const left = wishes.length - poppedCount;

  const handleBoxClick = () => {
    if (giftTaps >= 3) return;
    const nextTaps = giftTaps + 1;
    setGiftTaps(nextTaps);

    if (nextTaps < 3) {
      const a = nextTaps * 8;
      if (boxRef.current) {
        boxRef.current.animate(
          [0, -a, a, -a, a, 0].map((x, i) => ({
            transform: `translateX(${x}px) rotate(${x / 2}deg)`,
            offset: i / 5,
          })),
          { duration: 420 }
        );
      }
      pop();
      giftShake(nextTaps);
    } else {
      // Open box!
      if (boxRef.current) {
        const [x, y] = centre(boxRef.current);
        burst(x, y, 95, 14);
      }
      pop();
      tapChime();
      sparkleChime();
    }
  };

  const handleBalloonClick = (index, color, e) => {
    if (poppedBalloons.includes(index)) return;

    const [x, y] = centre(e.currentTarget);
    burst(x, y, 32, 8, [color, "#fff4e6", "#ffd700"]);
    pop();

    const newPopped = [...poppedBalloons, index];
    setPoppedBalloons(newPopped);

    if (newPopped.length === wishes.length) {
      onComplete?.();
      rain(75);
    }
  };

  const hint =
    giftTaps === 0
      ? "Tap the box three times to open it."
      : giftTaps === 1
      ? "It moved! Two more taps."
      : giftTaps === 2
      ? "One more tap. Go on!"
      : left > 0
      ? `Your wishes for this year are floating in there. Pop ${
          left === 1 ? "the last balloon" : "the balloons"
        } to release them!`
      : "All wishes set free for your year ahead! ✨";

  return (
    <section ref={ref} className="scene" id="gift" data-tone="pink" hidden={hidden}>
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          Delivered today
        </p>
        <h1 className="rise" style={{ "--i": 1 }} id="gift-title" tabIndex={-1}>
          {isOpen ? "It was filled with balloons!" : "Something in here is moving..."}
        </h1>
        <p className="lede rise" style={{ "--i": 2 }} id="gift-hint">
          {hint}
        </p>
      </div>

      <div className="stage" data-gesture="true">
        {isOpen && (
          <div className="balloons" id="balloons">
            {wishes.map((w, i) => {
              const isPopped = poppedBalloons.includes(i);
              const color = BALLOON_COL[i % BALLOON_COL.length];
              return (
                <div key={i} className="cell" style={{ "--i": i }}>
                  {!isPopped ? (
                    <button
                      className="balloon"
                      aria-label={`Pop balloon ${i + 1}`}
                      style={{ "--c": color, "--i": i }}
                      onClick={(e) => handleBalloonClick(i, color, e)}
                    />
                  ) : (
                    <span className="wish">{w}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <button
          ref={boxRef}
          className={`giftbox ${isOpen ? "open" : ""}`}
          id="giftbox"
          aria-label={isOpen ? "Open gift box" : "Tap the gift box"}
          onClick={handleBoxClick}
        >
          <span className="gb-body" />
          <span className="gb-lid">
            <span className="gb-bow" />
          </span>
        </button>
      </div>
    </section>
  );
}
