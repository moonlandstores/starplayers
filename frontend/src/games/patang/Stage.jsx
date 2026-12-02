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
// Coordinates are fractions of the stage. One full wave takes eight seconds.
function flightPosition(ms) {
  const firstPeak = 8370;
  const time = Math.max(0, ms);
  if (time < firstPeak) {
    const progress = (1 - Math.cos(Math.PI * time / firstPeak)) / 2;
    return { x: .25 + .53 * progress, y: .72 - .51 * progress, rising: true };
  }
  const phase = (time - firstPeak) * Math.PI / 4000;
  return { x: .78, y: .21 + .15 * (1 - Math.cos(phase)), rising: Math.sin(phase) < 0 };
}

function crossingTime(x) {
  return Math.ceil(x <= 64 ? 8370 * Math.log2(x) : 50220 + 5390 * Math.log2(x / 64) / Math.log2(100 / 64));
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
      lastHud = -Infinity,
      lastPhase = "";
    const sprites = {
      body: loadSprite(MAIN_KITE), tail: loadSprite("poonch"),
      spark: loadSprite("chamak"), pull: loadSprite("flyer-pull"), cut: loadSprite("flyer-cut")
    };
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
      const cut = p === "cut";
      const flightMs = cut ? crossingTime(x) : Math.max(0, ms);
      const flight = flightPosition(flightMs);
      const sinceCut = cut ? Math.max(0, ms - flightMs) : 0;
      const fall = Math.min(1, sinceCut / 1950);
      const flutter = reduced ? 0 : Math.sin(fall * Math.PI * 5) * Math.sin(Math.PI * fall);
      const ground = .91;
      const px = flight.x + .055 * fall + .043 * flutter;
      let py = flight.y + (ground - flight.y) * fall ** 1.45;
      if (p === "waiting" && !reduced && ms > -1000 && ms < 0)
        py -= .018 * Math.sin(Math.PI * (1 + ms / 1000)) ** 2;

      g.clearRect(0, 0, w, h);
      const size = Math.min(w * .145, h * .18), sx = px * w, sy = py * h;
      const actor = cut ? sprites.cut : sprites.pull;
      const height = Math.min(82, h * .18, w * .15);
      const feetX = .162 * w, feetY = .865 * h;
      // A smooth pull and release about planted feet on each rising stretch.
      const startOfRise = flightMs < 8370 ? 0 : 12370 + 8000 * Math.floor((flightMs - 12370) / 8000);
      const riseMs = Math.max(0, flightMs - startOfRise);
      const riseDuration = flightMs < 8370 ? 8370 : 4000;
      const envelope = Math.min(1, riseMs / 280, Math.max(0, riseDuration - riseMs) / 280);
      const lean = p === "flying" && flight.rising && !reduced
        ? .15 * Math.sin(2 * Math.PI * riseMs / 900) * envelope : 0;
      const pullWidth = height * (ready(sprites.pull) ? sprites.pull.naturalWidth / sprites.pull.naturalHeight : .72);
      const gripX = pullWidth * .42, gripY = -height * .65;
      const anchorX = feetX + gripX * Math.cos(lean) - gripY * Math.sin(lean);
      const anchorY = feetY + gripX * Math.sin(lean) + gripY * Math.cos(lean);
      // Split the same sagging curve halfway, so both ends start at the cut.
      const originalX = flight.x * w, originalY = flight.y * h;
      const controlX = (anchorX + originalX) / 2;
      const controlY = (anchorY + originalY) / 2 + .06 * h;
      const ax = (anchorX + controlX) / 2, ay = (anchorY + controlY) / 2;
      const bx = (originalX + controlX) / 2, by = (originalY + controlY) / 2;
      const midX = (ax + bx) / 2, midY = (ay + by) / 2;
      g.save();
      g.strokeStyle = "rgba(255,232,187,.85)";
      g.lineWidth = Math.max(1, Math.min(1.7, w / 650));
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(anchorX, anchorY);
      if (!cut) {
        g.quadraticCurveTo(controlX, controlY, sx, sy);
      } else {
        const slack = 1 - Math.exp(-sinceCut / 300);
        const sway = reduced ? 0 : Math.sin(sinceCut / 140) * (1 - fall) * slack;
        const handEndX = midX + (anchorX + .035*w - midX) * slack;
        const handEndY = midY + (Math.min(.96*h, anchorY + .16*h) - midY) * slack;
        g.quadraticCurveTo(ax + (anchorX - ax)*slack + sway*w*.012,
          ay + (handEndY - ay)*slack, handEndX, handEndY);
        g.moveTo(sx, sy);
        const kiteEndY = Math.min(.98*h, sy + .15*h);
        g.quadraticCurveTo(bx + (sx - bx)*slack, by + (kiteEndY - by)*slack,
          midX + (sx - .04*w - midX)*slack - sway*w*.022,
          midY + (kiteEndY - midY)*slack);
      }
      g.stroke();
      g.restore();
      if (ready(actor)) {
        const width = height * actor.naturalWidth / actor.naturalHeight;
        g.save();
        g.translate(feetX, feetY);
        g.rotate(lean);
        g.drawImage(actor, -width * .54, -height, width, height);
        g.restore();
      }
      kite(
        g, sprites,
        sx,
        sy,
        size,
        0.12 +
          (cut ? .52 * flutter + .78 * fall : 0.09 * Math.sin(sec * 2)),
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
      // Keep motion on requestAnimationFrame; text and tint need fewer DOM writes.
      if (p === lastPhase && t - lastHud < 40) return;
      lastPhase = p;
      lastHud = t;
      const label =
        p === "waiting"
          ? Math.max(1, Math.ceil(-ms / 1000)) + "s"
          : x.toFixed(2) + "x";
      if (title.current.textContent !== label)
        title.current.textContent = label;
      night.current.style.opacity = Math.min(0.7, Math.log2(x) * 0.12);
      if (p === "waiting") meter.current.style.transform =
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
