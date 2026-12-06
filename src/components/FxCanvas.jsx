import { useEffect, useRef } from "react";
import { initFx, destroyFx } from "../utils/fx";

export default function FxCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (canvasRef.current) {
      initFx(canvasRef.current);
    }
    return () => {
      destroyFx();
    };
  }, []);

  return <canvas ref={canvasRef} id="fx" aria-hidden="true" />;
}
