import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let stop = () => {};
    let dead = false;
    void import("@/stratos/game").then((mod) => {
      if (dead || !ref.current) return;
      stop = mod.mountStratos(ref.current);
    });
    return () => {
      dead = true;
      stop();
    };
  }, []);

  return (
    <main ref={ref} className="stratos-root">
      <div className="boot" id="boot">
        <div className="boot-card">
          <p className="boot-mark">STRATOS</p>
          <p className="boot-vortex">// VORTEX</p>
          <p className="boot-stage">Initializing renderer</p>
          <div className="boot-track" aria-hidden="true"><i style={{ width: "4%" }} /></div>
          <div className="boot-meta"><span>4%</span></div>
        </div>
      </div>
    </main>
  );
}
