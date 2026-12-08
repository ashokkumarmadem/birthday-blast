import { useEffect, useRef } from "react";
import { DEFAULT_BIRTHDAY, calculateBirthdayStats } from "../../config/birthdayData";
import { playSong, pop, tapChime, sparkleChime } from "../../utils/audio";
import { firework, confettiCannon, burst } from "../../utils/fx";

export default function FinaleScene({ hidden, ref, birthdayData = DEFAULT_BIRTHDAY }) {
  const showTimerRef = useRef(null);

  useEffect(() => {
    if (hidden) return;

    const launch = () => {
      if (!document.hidden) {
        firework(
          window.innerWidth * (0.12 + Math.random() * 0.76),
          window.innerHeight * (0.1 + Math.random() * 0.45)
        );
      }
    };

    launch();
    showTimerRef.current = setInterval(launch, 800);

    return () => {
      if (showTimerRef.current) clearInterval(showTimerRef.current);
    };
  }, [hidden]);

  const handleClick = (e) => {
    if (e.target.closest("button")) return;
    firework(e.clientX, e.clientY);
    pop();
  };

  const handleConfettiCannon = () => {
    tapChime();
    sparkleChime();
    confettiCannon(window.innerWidth * 0.2, window.innerHeight * 0.95, -Math.PI / 2.5);
    confettiCannon(window.innerWidth * 0.8, window.innerHeight * 0.95, -Math.PI / 1.6);
    burst(window.innerWidth / 2, window.innerHeight * 0.5, 70, 12);
  };

  const bdayStats = calculateBirthdayStats(birthdayData.birthDate);
  const displayAge = bdayStats ? bdayStats.age : birthdayData.age;

  const levelText =
    displayAge == null
      ? "✨ New Year of Magic Unlocked ✨"
      : `🌟 Level ${displayAge} Unlocked 🌟`;

  return (
    <section
      ref={ref}
      className="scene"
      id="finale"
      data-tone="dark"
      hidden={hidden}
      onClick={handleClick}
    >
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          {levelText}
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Many happy returns, {birthdayData.name}!
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          Now go and celebrate, enjoy your cake, and make this your best year yet. Tap anywhere in the sky for more fireworks!
        </p>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginTop: "8px" }}>
          <button
            className="link-btn rise"
            style={{ "--i": 3 }}
            id="play-song"
            onClick={playSong}
          >
            🎵 Play the song again
          </button>
          <button
            className="link-btn rise"
            style={{ "--i": 4, textDecoration: "none", background: "var(--amber)", color: "var(--ink)", padding: "10px 20px", borderRadius: "999px" }}
            onClick={handleConfettiCannon}
          >
            🎉 Fire Confetti Cannon
          </button>
        </div>
      </div>
    </section>
  );
}
