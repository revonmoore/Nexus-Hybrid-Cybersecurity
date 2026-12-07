/* World map helper shared by the globes: Natural Earth 1:110m country outlines (public/data/countries-110m.json, TopoJSON).
   Outlines are turned into 3D points on a unit sphere once; drawLand rotates and paints them every frame. */
export interface Topo { transform: { scale: number[]; translate: number[] }; arcs: number[][][]; objects: { countries: { geometries: { type: string; arcs: any }[] } } }
export function decodeCountries(t: Topo): Float32Array[] {
  const { scale, translate } = t.transform;
  const arcs = t.arcs.map((arc) => { let x = 0, y = 0; return arc.map((d) => { x += d[0]!; y += d[1]!; return [x * scale[0]! + translate[0]!, y * scale[1]! + translate[1]!]; }); });
  const arcPts = (i: number) => (i >= 0 ? arcs[i]! : arcs[~i]!.slice().reverse());
  const rings: Float32Array[] = [];
  const addRing = (idx: number[]) => {
    const pts: number[][] = [];
    idx.forEach((ai, k) => { const a = arcPts(ai); pts.push(...(k ? a.slice(1) : a)); });
    const out = new Float32Array(pts.length * 3);
    pts.forEach((q, i) => { const la = q[1]! * Math.PI / 180, lo = q[0]! * Math.PI / 180; out[i * 3] = Math.cos(la) * Math.sin(lo); out[i * 3 + 1] = Math.sin(la); out[i * 3 + 2] = Math.cos(la) * Math.cos(lo); });
    rings.push(out);
  };
  for (const g of t.objects.countries.geometries) {
    const polys: number[][][] = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    for (const poly of polys) for (const ring of poly) addRing(ring);
  }
  return rings;
}
export function drawLand(ctx: CanvasRenderingContext2D, land: Float32Array[], rot: number, tilt: number, R: number, cx: number, cy: number, color: string, dpr: number, fillAlpha = 0.13, lineAlpha = 0.5) {
  if (!land.length) return;
  const cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(tilt), stt = Math.sin(tilt);
  ctx.beginPath();
  for (const ring of land) {
    for (let i = 0; i < ring.length; i += 3) {
      const vx = ring[i]!, vy = ring[i + 1]!, vz = ring[i + 2]!;
      const x = vx * cr - vz * sr, z0 = vx * sr + vz * cr, y = vy * ct - z0 * stt, z = vy * stt + z0 * ct;
      let px = x, py = y;
      if (z < 0) { const d = Math.hypot(x, y) || 1; px = x / d; py = y / d; }
      if (i === 0) ctx.moveTo(cx + px * R, cy - py * R); else ctx.lineTo(cx + px * R, cy - py * R);
    }
    ctx.closePath();
  }
  ctx.fillStyle = color; ctx.globalAlpha = fillAlpha; ctx.fill();
  ctx.beginPath();
  for (const ring of land) {
    let on = false;
    for (let i = 0; i < ring.length; i += 3) {
      const vx = ring[i]!, vy = ring[i + 1]!, vz = ring[i + 2]!;
      const x = vx * cr - vz * sr, z0 = vx * sr + vz * cr, y = vy * ct - z0 * stt, z = vy * stt + z0 * ct;
      if (z > 0) { if (on) ctx.lineTo(cx + x * R, cy - y * R); else ctx.moveTo(cx + x * R, cy - y * R); on = true; } else on = false;
    }
  }
  ctx.strokeStyle = color; ctx.globalAlpha = lineAlpha; ctx.lineWidth = 0.9 * dpr; ctx.lineJoin = "round"; ctx.stroke();
  ctx.globalAlpha = 1;
}
