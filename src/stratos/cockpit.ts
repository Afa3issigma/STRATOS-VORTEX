import * as THREE from "three";

// Project the local horizon onto the windscreen using the camera's vertical FOV.
export function cockpit(hud: HTMLElement) {
  const glass = document.createElement("canvas");
  glass.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  hud.prepend(glass);
  const ctx = glass.getContext("2d")!;
  return (active: boolean, camera: THREE.PerspectiveCamera, pitch: number, roll: number, yaw: number) => {
    glass.hidden = !active;
    if (!active) return;
    const w = hud.clientWidth;
    const h = hud.clientHeight;
    const px = Math.min(2, window.devicePixelRatio);
    if (glass.width !== Math.round(w * px) || glass.height !== Math.round(h * px)) {
      glass.width = Math.round(w * px);
      glass.height = Math.round(h * px);
    }
    ctx.setTransform(px, 0, 0, px, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    // Padded canopy sill, structural bows and their thin metallic inner edges.
    const rim = ctx.createLinearGradient(0, h * 0.33, 0, h * 0.5);
    rim.addColorStop(0, "#435360");
    rim.addColorStop(0.16, "#1a2834");
    rim.addColorStop(0.48, "#0e1720");
    rim.addColorStop(1, "#060b10");
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.moveTo(-w / 2, h * 0.28);
    ctx.lineTo(-w * 0.25, h * 0.42);
    ctx.bezierCurveTo(-w * 0.16, h * 0.41, -w * 0.15, h * 0.33, 0, h * 0.33);
    ctx.bezierCurveTo(w * 0.15, h * 0.33, w * 0.16, h * 0.41, w * 0.25, h * 0.42);
    ctx.lineTo(w / 2, h * 0.28);
    ctx.lineTo(w / 2, h / 2);
    ctx.lineTo(-w / 2, h / 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(w * 0.28, h * 0.42);
      ctx.bezierCurveTo(w * 0.48, h * 0.13, w * 0.49, -h * 0.4, w * 0.22, -h * 0.56);
      for (const [width, color] of [
        [0.045, "#080f16"],
        [0.034, "#24333d"],
        [0.026, "#101a22"],
      ] as const) {
        ctx.lineWidth = Math.min(w, h) * width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.strokeStyle = ctx.fillStyle = "#abffe2";
    ctx.shadowColor = "#003a36";
    ctx.shadowBlur = 3;
    ctx.lineWidth = 1.6;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 13px monospace";
    const line = (x: number, y: number, endX: number, endY: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    };
    const heading = THREE.MathUtils.euclideanModulo(Math.round((-yaw * 180) / Math.PI), 360);
    ctx.fillText("HDG  " + String(heading).padStart(3, "0") + "°", 0, h * 0.393);
    line(-29, 0, -9, 0);
    line(29, 0, 9, 0);
    line(0, -15, 0, -8);
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    const focal = (h * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
    ctx.rotate(roll);
    for (let degree = -80; degree <= 80; degree += 10) {
      const angle = pitch - (degree * Math.PI) / 180;
      if (Math.abs(angle) > 0.42) continue;
      const y = focal * Math.tan(angle);
      if (Math.abs(y) > h * 0.235) continue;
      const len = Math.min(w * 0.15, degree === 0 ? 125 : 68);
      ctx.setLineDash(degree < 0 ? [5, 4] : []);
      for (const side of [-1, 1]) {
        line(side * 35, y, side * len, y);
        line(side * len, y, side * len, y + Math.sign(degree) * 6);
      }
      ctx.fillText(String(degree), len + 17, y);
    }
    ctx.restore();
  };
}
