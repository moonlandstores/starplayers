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
const asset = name => "/images/patang/" + name + ".png";
const MAIN_KITE = "patang"; // Use "patang-bans" for the bamboo artwork.
function loadSprite(name) {
  const image = new Image();
  image.src = asset(name);
  return image;
}
function ready(image) { return image.complete && image.naturalWidth > 0; }
function kite(g, sprites, x, y, size, angle, t) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const height = 1.4 * size;
  if (ready(sprites.tail)) {
    g.save();
    g.translate(0, height * .47);
    g.rotate(Math.sin(t) * .19);
    g.drawImage(sprites.tail, -size * .14, 0, size * .28, size * .74);
    g.restore();
  }
  if (ready(sprites.body)) {
    const width = height * sprites.body.naturalWidth / sprites.body.naturalHeight;
    g.drawImage(sprites.body, -width / 2, -height / 2, width, height);
  }
  g.restore();
}
function Layer({name, className}) {
  return <img src={asset(name)} alt="" draggable={false} className={className}
    style={{background:"transparent", opacity:1, clipPath:"none", transform:"none", pointerEvents:"none", objectFit:"fill"}} />;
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
    const sprites = {body:loadSprite(MAIN_KITE), tail:loadSprite("poonch"), line:loadSprite("dor"), spark:loadSprite("chamak")};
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
        const anchorX = w * .105, anchorY = h * .866;
        if (ready(sprites.line) && sy < anchorY && sx > anchorX) {
          g.drawImage(sprites.line, anchorX, sy, sx - anchorX, anchorY - sy);
        }
        g.globalAlpha = 1;
      }
      kite(
        g, sprites,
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
        if (m && x / m < 1.09 && ready(sprites.spark)) {
          const sparkSize = Math.max(7, size * .12);
          for (let i = 0; i < 9; i++) {
            const a = i * 2.4 + sec * 0.6,
              r = size * (0.64 + (x / m - 1) * 3);
            g.drawImage(sprites.spark, sx + Math.cos(a) * r - sparkSize/2, sy + Math.sin(a) * r - sparkSize/2, sparkSize, sparkSize);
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
    <section className={"pu-stage " + s.phase} aria-label="Live udaan" style={{backgroundImage: `url(${asset("aasman-shaam")})`, backgroundSize:"100% 100%"}}>
      <div className="pu-night" ref={night} />
      <Layer className="pu-sun" name="suraj" />
      <Layer className="pu-cloud c1" name="baadal" />
      <Layer className="pu-cloud c2" name="baadal" />
      <Layer className="pu-far f1" name="door-ki-patang-neeli" />
      <Layer className="pu-far f2" name="door-ki-patang-hari" />
      <Layer className="pu-far f3" name="door-ki-patang-sunahri" />
      <Layer className="pu-roofs" name="chhatein-peeche" />
      <Layer className="pu-roofs" name="chhatein-aage" />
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
