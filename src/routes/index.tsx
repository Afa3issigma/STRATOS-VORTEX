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
      <p className="boot">STRATOS // VORTEX</p>
    </main>
  );
}
