import { useRef } from "react";
import { DEFAULT_BIRTHDAY } from "../../config/birthdayData";

export default function IntroScene({ hidden, ref, birthdayData = DEFAULT_BIRTHDAY }) {
  const introRef = useRef(null);

  const handlePointerMove = (e) => {
    if (introRef.current) {
      introRef.current.style.setProperty("--mx", `${e.clientX}px`);
      introRef.current.style.setProperty("--my", `${e.clientY}px`);
    }
  };

  const motes = Array.from({ length: 22 }, (_, i) => ({
    id: i,
    left: `${(i * 37) % 100}%`,
    top: `${(i * 61) % 100}%`,
  }));

  return (
    <section
      ref={(el) => {
        introRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      className="scene"
      id="intro"
      data-tone="dark"
      hidden={hidden}
      onPointerMove={handlePointerMove}
    >
      {motes.map((m) => (
        <span
          key={m.id}
          className="mote"
          style={{ "--i": m.id, left: m.left, top: m.top }}
        />
      ))}
      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          A surprise from {birthdayData.from}
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Hey, {birthdayData.name}.
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          It's very dark in here. Somebody must have lit the candles and left them for you.
        </p>
      </div>
    </section>
  );
}
