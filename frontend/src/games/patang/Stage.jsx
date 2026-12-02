import React, { useEffect, useRef } from "react";

export function multiplier(ms) {
  const slope = 5390 / Math.log2(100 / 64);
  return Math.min(
    1000,
    Math.floor(
      100 *
        (ms <= 50220
          ? 2 ** (Math.max(0, ms) / 8370)
          : 64 * 2 ** ((ms - 50220) / slope)) +
        1e-8,
    ) / 100,
  );
}
export function elapsed(s) {
  return s.now - s.start + performance.now() - s.anchor;
}
function polygon(g, points, color) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = color;
  g.fill();
}
function kite(g, x, y, size, angle, t) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  g.strokeStyle = "#ffe99c";
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(0, 0.65);
  g.bezierCurveTo(0.23 * Math.sin(t), 1, -0.2, 1.05, 0.06 * Math.cos(t), 1.35);
  g.stroke();
  polygon(
    g,
    [
      [0, -0.68],
      [-0.57, 0],
      [0, 0.04],
    ],
    "#ff508b",
  );
  polygon(
    g,
    [
      [0, -0.68],
      [0.57, 0],
      [0, 0.04],
    ],
    "#ffb329",
  );
  polygon(
    g,
    [
      [-0.57, 0],
      [0, 0.04],
      [0, 0.68],
    ],
    "#bf1856",
  );
  polygon(
    g,
    [
      [0.57, 0],
      [0, 0.04],
      [0, 0.68],
    ],
    "#e58200",
  );
  g.strokeStyle = "#673353";
  g.lineWidth = 0.018;
  g.beginPath();
  g.moveTo(0, -0.68);
  g.lineTo(0, 0.68);
  g.moveTo(-0.57, 0);
  g.quadraticCurveTo(0, -0.095, 0.57, 0);
  g.stroke();
  g.restore();
}
export default function Stage({ snapshot: s, online }) {
  const ref = useRef(),
    current = useRef(),
    title = useRef(),
    meter = useRef(),
    night = useRef();
  current.current = s;
  useEffect(() => {
    const c = ref.current,
      g = c.getContext("2d");
    let w,
      h,
      frame,
      last = -1,
      round = 0,
      lastPhase = "",
      crashedAt = 0,
      lastPos = [0.12, 0.84],
      fallFrom = lastPos;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function resize() {
      const box = c.getBoundingClientRect();
      w = box.width;
      h = box.height;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    resize();
    function draw(t) {
      frame = requestAnimationFrame(draw);
      if (t - last < (reduced ? 80 : 15)) return;
      last = t;
      const v = current.current,
        ms = elapsed(v),
        p = v.phase,
        x = v.crash ?? multiplier(ms),
        sec = t / 1000;
      if (v.id !== round) {
        round = v.id;
        lastPos = [0.12, 0.84];
      }
      if (p === "cut" && lastPhase !== "cut") {
        crashedAt = t;
        fallFrom = lastPos;
      }
      lastPhase = p;
      const f = 1 - Math.exp(-Math.max(0, ms) / 5900);
      let px = 0.12 + 0.67 * f,
        py = 0.84 - 0.65 * f;
      if (!reduced) {
        py += 0.014 * Math.sin(sec * 2.2) * f;
        px += 0.011 * Math.sin(sec * 1.5) * f;
      }
      if (p === "waiting") {
        px = 0.12;
        py = 0.84 - (ms > -1000 ? 0.023 * Math.abs(Math.sin(ms / 150)) : 0);
      }
      if (p === "cut") {
        const fall = Math.min(1, (t - crashedAt) / 1250);
        px = fallFrom[0] + 0.085 * fall;
        py = fallFrom[1] + fall * fall * 0.95;
      }
      lastPos = [px, py];
      g.clearRect(0, 0, w, h);
      const size = Math.min(w * 0.145, h * 0.18),
        sx = px * w,
        sy = py * h;
      if (p !== "cut" || t - crashedAt < 450) {
        g.globalAlpha =
          p === "cut" ? Math.max(0, 1 - (t - crashedAt) / 450) : 0.92;
        g.strokeStyle = "#ffe8c6";
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(w * 0.105, h * 0.866);
        g.quadraticCurveTo(w * (0.12 + 0.48 * (px - 0.12)), h * 0.84, sx, sy);
        g.stroke();
        g.globalAlpha = 1;
      }
      kite(
        g,
        sx,
        sy,
        size,
        0.12 +
          0.09 * Math.sin(sec * 2) +
          (p === "cut" ? (t - crashedAt) / 260 : 0),
        sec * 4,
      );
      if (p === "flying" && !reduced) {
        const m = [2, 5, 10, 20].findLast((v) => x >= v);
        if (m && x / m < 1.09) {
          g.fillStyle = "#fff2bf";
          for (let i = 0; i < 9; i++) {
            const a = i * 2.4 + sec * 0.6,
              r = size * (0.64 + (x / m - 1) * 3);
            g.fillRect(sx + Math.cos(a) * r, sy + Math.sin(a) * r, 3, 3);
          }
        }
      }
      const label =
        p === "waiting"
          ? Math.max(1, Math.ceil(-ms / 1000)) + "s"
          : x.toFixed(2) + "x";
      if (title.current.textContent !== label)
        title.current.textContent = label;
      night.current.style.opacity = Math.min(0.7, Math.log2(x) * 0.12);
      meter.current.style.transform =
        "scaleX(" + Math.max(0, Math.min(1, 1 + ms / 6000)) + ")";
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);
  return (
    <section className={"pu-stage " + s.phase} aria-label="Live udaan">
      <div className="pu-night" ref={night} />
      <div className="pu-sun" />
      <i className="pu-cloud c1" />
      <i className="pu-cloud c2" />
      <i className="pu-far f1" />
      <i className="pu-far f2" />
      <i className="pu-far f3" />
      <svg
        className="pu-roofs"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          fill="#160d29"
          d="M0 60h58V49h28v11h47V41h62v18h25V32h22V21h18v11h17v28h69V45q23-29 46 0v16h66V48h48V34h41v19h44V42h27V27h21v15h37v17h58V38h56v12h39V35q19-22 38 0v24h47V44h49v56H0Z"
        />
        <path
          fill="#10091e"
          d="M0 85h90V71h162v12h150V72h140v14h139V74h180v10h139v16H0Z"
        />
      </svg>
      <canvas ref={ref} aria-hidden="true" />
      <div className="pu-center">
        {s.phase === "cut" && <b>KAI PO CHE!</b>}
        {s.phase === "waiting" && <b>Agli udaan</b>}
        <strong ref={title} />
        <small>
          {!online
            ? "Connection wapas aa raha hai…"
            : s.phase === "waiting"
              ? "Bet lagao — patang chhat se uthne wali hai"
              : s.phase === "cut"
                ? "Dor kat gayi — agli udaan jaldi"
                : "Patang ud rahi hai… dor kabhi bhi kat sakti hai"}
        </small>
        <div className="pu-meter" hidden={s.phase !== "waiting"}>
          <i ref={meter} />
        </div>
      </div>
      <footer>
        <b>UDAAN #{s.id}</b>
        <b>{s.players} KHILADI</b>
      </footer>
    </section>
  );
}
