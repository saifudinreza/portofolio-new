// Procedural textures for trees and shrubs: leaf sprigs, fir sprigs, single leaves and bark.
import { rng } from './layout';
import { draw, texture } from './textures';

/** One almond-shaped leaf with a midrib and side veins, pointing up (-y on the canvas), lit from the top left. */
function paintLeaf(g: CanvasRenderingContext2D, x: number, y: number, len: number, wid: number, angle: number, shade: number, warm = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const grad = g.createLinearGradient(-wid, -len, wid, 0);
  // warm leaves lose some blue, like leaves that catch more sun
  const tone = (v: number) => `rgb(${Math.round(v * shade)},${Math.round(v * shade * (1 - warm * 0.04))},${Math.round(v * shade * (1 - warm * 0.35))})`;
  grad.addColorStop(0, tone(255));
  grad.addColorStop(1, tone(178));
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(wid, -len * 0.2, wid * 0.75, -len * 0.7, 0, -len);
  g.bezierCurveTo(-wid * 0.75, -len * 0.7, -wid, -len * 0.2, 0, 0);
  g.fill();
  g.strokeStyle = `rgba(0,0,0,${0.2 * shade})`;
  g.lineWidth = Math.max(1, len * 0.03);
  g.beginPath();
  g.moveTo(0, -len * 0.05);
  g.lineTo(0, -len * 0.9);
  g.stroke();
  g.lineWidth = Math.max(0.6, len * 0.014);
  g.beginPath();
  for (const at of [0.25, 0.45, 0.65]) {
    for (const side of [-1, 1]) {
      g.moveTo(0, -len * at);
      g.lineTo(side * wid * 0.55, -len * (at + 0.14));
    }
  }
  g.stroke();
  g.restore();
}

/** A spray of twigs with small leaves on transparent ground, for alpha-tested canopy cards. Tinted by vertex/instance colour. */
export function leafClusterMap() {
  return texture('leaf-cluster', () =>
    draw([256, 256], (g, w, h) => {
      const r = rng(5);
      const twigs = 7;
      const leaves: [number, number, number, number, number, number][] = [];
      for (let t = 0; t < twigs; t++) {
        const a = (t / twigs) * Math.PI * 2 + (r() - 0.5) * 0.5;
        const reach = w * (0.24 + r() * 0.12);
        for (let k = 0; k < 6; k++) {
          const d = (reach * (k + 0.6)) / 5.6;
          const side = k % 2 ? 1 : -1;
          const len = 38 + r() * 16;
          leaves.push([w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, len, len * (0.3 + r() * 0.08), a + Math.PI / 2 + side * (0.35 + r() * 0.6), 0.58 + 0.3 * (k / 5) + r() * 0.14]);
        }
      }
      // inner leaves first: darker, and overlapped by the outer ones
      leaves.sort((p, q) => p[5] - q[5]);
      for (const [x, y, len, wid, a, shade] of leaves) paintLeaf(g, x, y, len, wid, a, shade, r());
    }));
}

/** Leaves packed edge to edge with shade between them, for the solid core that shows through the gaps in a canopy. */
export function foliageFillMap() {
  return texture('foliage-fill', () =>
    draw([256, 256], (g, w, h) => {
      const r = rng(47);
      g.fillStyle = 'rgb(58,58,58)';
      g.fillRect(0, 0, w, h);
      const count = 150;
      for (let i = 0; i < count; i++) {
        const x = r() * w;
        const y = r() * h;
        const len = 34 + r() * 16;
        const a = r() * Math.PI * 2;
        const shade = 0.3 + 0.6 * (i / count) + r() * 0.1;
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) paintLeaf(g, x + ox, y + oy, len, len * 0.34, a, shade);
      }
    }), { repeat: [3, 2] });
}

/** Clusters of five-petalled cherry blossom with a few young leaves. */
export function blossomMap() {
  return texture('blossom-cluster', () =>
    draw([256, 256], (g, w, h) => {
      const r = rng(29);
      for (let i = 0; i < 6; i++) {
        const a = r() * Math.PI * 2;
        paintLeaf(g, w / 2 + Math.cos(a) * w * 0.22, h / 2 + Math.sin(a) * h * 0.22, 40, 10, a + Math.PI / 2, 0.55, 0.4);
      }
      for (let i = 0; i < 30; i++) {
        const a = i * 2.4;
        const d = w * 0.39 * Math.sqrt((i + 0.4) / 30);
        const s = 18 + r() * 8;
        const shade = 0.78 + r() * 0.22;
        g.save();
        g.translate(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d);
        g.rotate(r() * 6.3);
        g.scale(1, 0.75 + r() * 0.25);
        for (let k = 0; k < 5; k++) {
          g.rotate((Math.PI * 2) / 5);
          const grad = g.createLinearGradient(0, 0, 0, -s);
          grad.addColorStop(0, `rgb(${Math.round(225 * shade)},${Math.round(150 * shade)},${Math.round(170 * shade)})`);
          grad.addColorStop(0.5, `rgb(${Math.round(255 * shade)},${Math.round(246 * shade)},${Math.round(248 * shade)})`);
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(s * 0.62, -s * 0.35, s * 0.45, -s, 0, -s * 0.88);
          g.bezierCurveTo(-s * 0.45, -s, -s * 0.62, -s * 0.35, 0, 0);
          g.fill();
        }
        g.fillStyle = 'rgb(235,190,90)';
        g.beginPath();
        g.arc(0, 0, s * 0.14, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }));
}

/** A whole fir frond, base at the bottom: one stem, side twigs that shorten towards the tip, needles on all of them. */
export function needleMap() {
  return texture('needles', () =>
    draw([256, 256], (g, w, h) => {
      const r = rng(8);
      g.lineCap = 'round';
      const twig = (x0: number, y0: number, angle: number, len: number) => {
        const dx = Math.sin(angle);
        const dy = -Math.cos(angle);
        g.strokeStyle = 'rgb(120,96,74)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 + dx * len, y0 + dy * len);
        g.stroke();
        for (let d = 2; d <= len; d += 5.5) {
          const needle = (17 + r() * 5) * (1 - 0.45 * (d / len));
          for (const side of [-1, 1]) {
            const a = angle + side * (0.75 + r() * 0.25);
            const v = 150 + 100 * (d / len) * (0.6 + r() * 0.4);
            g.strokeStyle = `rgb(${Math.round(v * 0.96)},${Math.round(v)},${Math.round(v * 0.9)})`;
            g.lineWidth = 2.4;
            g.beginPath();
            g.moveTo(x0 + dx * d, y0 + dy * d);
            g.lineTo(x0 + dx * d + Math.sin(a) * needle, y0 + dy * d - Math.cos(a) * needle);
            g.stroke();
          }
        }
      };
      for (let k = 0; k < 6; k++) {
        const f = k / 6;
        for (const side of [-1, 1]) twig(w / 2, h - 14 - f * h * 0.78, side * (0.95 - f * 0.25), w * 0.42 * (1 - f * 0.78));
      }
      twig(w / 2, h - 2, 0, h * 0.92);
    }));
}

/** A single leaf, for the ones drifting down. */
export function singleLeafMap() {
  return texture('leaf-single', () =>
    draw([64, 64], (g, w, h) => paintLeaf(g, w / 2, h - 4, h - 8, 16, 0, 1)));
}

/** Bark: long plates split by dark, wandering fissures, with fine grain and pale lichen; tinted by the material colour. */
export function barkMap() {
  return texture('bark', () =>
    draw([128, 256], (g, w, h) => {
      const r = rng(13);
      g.fillStyle = '#e6ded4';
      g.fillRect(0, 0, w, h);
      // wandering vertical lines; a whole number of waves over the height, so the texture tiles
      const line = (x: number, style: string, width: number, wander: number, phase: number) => {
        g.strokeStyle = style;
        g.lineWidth = width;
        for (const ox of [-w, 0, w]) {
          g.beginPath();
          for (let y = -8; y <= h + 8; y += 8) {
            const t = (y / h) * Math.PI * 2;
            g.lineTo(x + ox + (Math.sin(t * 2 + phase) + 0.6 * Math.sin(t * 5 + phase * 2.3)) * wander, y);
          }
          g.stroke();
        }
      };
      for (let i = 0; i < 90; i++) line(r() * w, `rgba(70,48,30,${0.08 + r() * 0.12})`, 0.8 + r(), 2, r() * 6.3);
      for (let i = 0; i < 11; i++) {
        const x = ((i + r() * 0.6) / 11) * w;
        const phase = r() * 6.3;
        line(x + 2.5, 'rgba(255,248,236,0.45)', 2, 5, phase);
        line(x, 'rgba(38,24,14,0.62)', 2.5 + r() * 2.5, 5, phase);
      }
      // cracks across the plates
      for (let i = 0; i < 46; i++) {
        const x = r() * w;
        const y = r() * h;
        g.strokeStyle = 'rgba(38,24,14,0.4)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 6 + r() * 8, y + (r() - 0.5) * 6);
        g.stroke();
      }
      for (let i = 0; i < 16; i++) {
        g.fillStyle = 'rgba(176,190,140,0.28)';
        g.beginPath();
        g.ellipse(r() * w, r() * h, 3 + r() * 6, 3 + r() * 5, 0, 0, Math.PI * 2);
        g.fill();
      }
    }), { repeat: [2, 2] });
}
