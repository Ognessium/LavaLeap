// Endless mode: procedural course generation + chunk streaming.
//
// Playability is guaranteed by construction, not luck:
//  - The course is a chain of segments, each starting at the previous segment's
//    landing platform ("anchor": x, topY, north edge z) and ending on a new
//    landing platform that becomes the next anchor.
//  - Every jump respects hard limits derived from the physics
//    (jump apex ~2.85m, ~5.9m flat jump distance at walk speed):
//    edge gaps <= 3.4m, rises per jump <= 1.6m (except bounce pads, whose
//    landing platforms are placed from the actual flight-time maths).
//  - Hazards always leave a safe waiting spot or are jumpable:
//    sweepers/spinners keep safe island corners, fireball beams have refuge
//    pads between lanes, vanishing platforms use phase offsets whose solid
//    windows chain feasibly (verified timeline), movers never overlap the
//    islands they serve.
// Difficulty ramps with distance travelled.

import { LevelRuntime, mulberry32 } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class EndlessGenerator {
  constructor(seed, genOffset = 0) {
    this.genOffset = genOffset; // difficulty mode shifts the difficulty curve
    this.rng = mulberry32(seed);
    this.x = 0; this.y = 2; this.zEdge = 19; // anchor: centre x, topY, north edge z of current platform
    this.anchorW = 10;
    this.segments = 0;
    this.distance = 0;
    this.first = true;
    this.chunkMaxZ = 29;
    this.pending = this.emptySpecs();
    this.pending.platforms.push({ t: 'static', x: 0, y: 2, z: 24, w: 10, d: 10, h: 1.6 });
  }
  emptySpecs() { return { platforms: [], gems: [], hazards: [], checkpoints: [] }; }
  rand(a, b) { return a + this.rng() * (b - a); }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length) % arr.length]; }
  get difficulty() { return clamp((this.distance - 40) / 650 + this.genOffset, 0, 1); }

  generateChunk(n = 6) {
    const specs = this.first ? this.pending : this.emptySpecs();
    const maxZ = this.chunkMaxZ;
    for (let i = 0; i < n; i++) this.nextSegment(specs);
    this.first = false;
    this.pending = this.emptySpecs();
    this.chunkMaxZ = this.zEdge;
    return { ...specs, minZ: this.zEdge, maxZ, midZ: (this.zEdge + maxZ) / 2 };
  }

  setAnchor(x, y, zEdge, w = 7) {
    this.x = x; this.y = clamp(y, 1.8, 13.5); this.zEdge = zEdge; this.anchorW = w;
  }
  // Island whose SOUTH edge is at southEdge (so it sits north of the anchor). Returns centre z.
  island(out, cx, topY, southEdge, w, d, h = 1.4) {
    const cz = southEdge - d / 2;
    out.platforms.push({ t: 'static', x: cx, y: topY, z: cz, w, d, h });
    return cz;
  }
  endAt(out, cx, topY, southEdge, w, d) {
    const cz = this.island(out, cx, topY, southEdge, w, d);
    this.setAnchor(cx, topY, cz - d / 2, w);
    return cz;
  }

  nextSegment(out) {
    this.segments++;
    const d = this.difficulty;
    let pool;
    if (this.segments <= 3) pool = ['sink', 'hops', 'stairsUp', 'beam'];
    else pool = ['sink', 'sink', 'hops', 'hops', 'stairsUp', 'stairsDown', 'beam', 'moverX', 'moverZ', 'bounce', 'vanish', 'sweeper', 'spinner', 'rest', 'pendulum', 'dropper', 'belt', 'pulse'];
    if (d > 0.25) pool.push('firebeam', 'vanish', 'spinner', 'pendulum', 'dropper', 'belt');
    if (d > 0.5) pool.push('firebeam', 'bounce', 'moverZ', 'orbit', 'dash', 'pulse');
    const t = this.pick(pool);
    this['seg_' + t](out, d);
    this.distance = 26 - this.zEdge;
    // Auto-checkpoint every 6 segments, in a safe corner of the anchor platform.
    if (this.segments % 6 === 0 && t !== 'rest') {
      out.checkpoints.push({
        x: this.x - (this.anchorW / 2 - 0.9), y: this.y, z: this.zEdge + 1.2,
      });
    }
  }

  // ---- templates (all head north, -Z) ----

  seg_hops(out, d) {
    const count = 2 + Math.floor(this.rand(0, 3));
    let px = this.x, py = this.y, pz = this.zEdge;
    for (let i = 0; i < count; i++) {
      const last = i === count - 1;
      const dy = clamp(this.rand(-0.9, 1.0), -1, 1);
      const ny = clamp(py + dy, 1.8, 13.5);
      let gap = this.rand(1.7, 2.3) + d * 0.7;
      if (dy > 0.4) gap = Math.min(gap, 2.5); else gap = Math.min(gap, 3.1);
      const w = last ? this.rand(6.5, 8) : clamp(this.rand(3.7, 4.7) - d * 0.5, 3.3, 5);
      const dep = last ? this.rand(6.5, 7.5) : clamp(this.rand(3.7, 4.7) - d * 0.5, 3.3, 5);
      const nx = clamp(px + this.rand(-1.5, 1.5) * (last ? 0.4 : 1), -8.5, 8.5);
      const south = pz - gap;
      const cz = this.island(out, nx, ny, south, w, dep);
      if (this.rng() < 0.45) out.gems.push({ x: (px + nx) / 2, y: Math.max(py, ny) + 1.25, z: pz - gap / 2 });
      if (last) this.setAnchor(nx, ny, cz - dep / 2, w);
      px = nx; py = ny; pz = cz - dep / 2;
    }
  }

  seg_sink(out, d) {
    const count = Math.min(6, 3 + Math.floor(this.rand(0, 2.4) + d * 2));
    const size = this.rand(2.3, 2.6);
    const spacing = this.rand(4.0, 4.3) + d * 0.4; // centre spacing (edge gap ~1.6-2.2)
    const phase = this.rand(0, 6.28);
    let py = this.y, pz = this.zEdge, px = this.x;
    for (let i = 0; i < count; i++) {
      const gapEdge = i === 0 ? this.rand(1.3, 2.0) : spacing - size + this.rand(-0.15, 0.2);
      const cz = pz - gapEdge - size / 2;
      const nx = clamp(this.x + Math.sin(phase + i * 0.85) * this.rand(0.7, 1.3), -8.5, 8.5);
      const ny = clamp(py + this.pick([-0.4, 0, 0, 0.4]), 1.8, 13.5);
      out.platforms.push({ t: 'sink', x: nx, y: ny, z: cz, w: size, d: size, h: 1.2, sinkSpeed: 0.45 + d * 0.3 });
      if (this.rng() < 0.35) out.gems.push({ x: nx, y: ny + 1.35, z: cz });
      px = nx; py = ny; pz = cz - size / 2;
    }
    const topY = clamp(py + this.rand(-0.4, 0.4), 1.8, 13.5);
    const cx = clamp(px + this.rand(-1, 1), -8.5, 8.5);
    this.endAt(out, cx, topY, pz - this.rand(1.4, 2.0), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_stairsUp(out, d) {
    if (this.y > 10.5) return this.seg_hops(out, d);
    const steps = 5 + Math.floor(this.rand(0, 3));
    const width = this.rand(4.4, 5.2), stepD = 1.3;
    for (let i = 0; i < steps; i++) {
      const top = this.y + 0.5 * (i + 1);
      out.platforms.push({
        t: 'static', x: this.x, y: top, z: this.zEdge - (stepD / 2 + i * stepD),
        w: width, d: stepD, h: top - this.y + 0.9, stair: true,
      });
      if (i === steps - 1 && this.rng() < 0.6) out.gems.push({ x: this.x, y: top + 1.3, z: this.zEdge - (stepD / 2 + i * stepD) });
    }
    const topY = this.y + steps * 0.5;
    const w = this.rand(7, 9), dep = this.rand(7, 8);
    this.endAt(out, this.x, topY, this.zEdge - steps * stepD, w, dep);
  }

  seg_stairsDown(out, d) {
    let steps = Math.floor((this.y - 1.8) / 0.5);
    steps = clamp(steps, 0, 7);
    if (steps < 3) return this.seg_hops(out, d);
    const width = this.rand(4.4, 5.2), stepD = 1.3;
    for (let i = 0; i < steps; i++) {
      const top = this.y - 0.5 * (i + 1);
      out.platforms.push({
        t: 'static', x: this.x, y: top, z: this.zEdge - (stepD / 2 + i * stepD),
        w: width, d: stepD, h: (this.y - top) + 0.9, stair: true,
      });
    }
    const topY = this.y - steps * 0.5;
    this.endAt(out, this.x, topY, this.zEdge - steps * stepD, this.rand(7, 8.5), this.rand(7, 8));
  }

  seg_beam(out, d) {
    const len = this.rand(9, 14) - d * 2;
    const w = clamp(this.rand(1.8, 2.3) - d * 0.3, 1.6, 2.3);
    const cz = this.zEdge - len / 2; // south edge touches anchor edge exactly (no overlap)
    out.platforms.push({ t: 'static', x: this.x, y: this.y, z: cz, w, d: len, h: 1.0 });
    if (this.rng() < 0.5) out.gems.push({ x: this.x, y: this.y + 1.25, z: cz });
    const topY = this.y + this.pick([0, 0, 0.5]);
    this.endAt(out, clamp(this.x + this.rand(-1, 1), -8.5, 8.5), topY, this.zEdge - len - this.rand(1.5, 2.2), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_moverX(out, d) {
    const moverCx = clamp(this.x + this.rand(-2, 2), -6.5, 6.5);
    const moverTop = this.y + this.pick([0, 0, 0.5]);
    const moverCz = this.zEdge - 4.3;
    const dist = this.rand(3.2, 4.2);
    out.platforms.push({
      t: 'move', x: moverCx, y: moverTop, z: moverCz, w: 3.2, d: 3.2, h: 0.8,
      axis: 'x', dist, speed: this.rand(0.5, 0.7) + d * 0.35, phase: this.rand(0, 6.28),
    });
    if (this.rng() < 0.6) out.gems.push({ x: moverCx, y: moverTop + 1.5, z: moverCz });
    const exitX = clamp(moverCx + this.rand(-1, 1) * (dist - 0.7), -9, 9);
    const exitTop = clamp(moverTop + this.pick([0, 1]), 1.8, 13.5);
    this.endAt(out, exitX, exitTop, moverCz - 1.6 - this.rand(1.5, 2.0), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_moverZ(out, d) {
    const dist = this.rand(4.2, 5.2);
    const moverTop = this.y + this.pick([0, 0, 0.5]);
    const cz = this.zEdge - 1.3 - 1.6 - dist; // southmost south-edge is 1.3m north of anchor edge
    out.platforms.push({
      t: 'move', x: this.x, y: moverTop, z: cz, w: 3.2, d: 3.2, h: 0.8,
      axis: 'z', dist, speed: this.rand(0.45, 0.65) + d * 0.3, phase: this.rand(0, 6.28),
    });
    if (this.rng() < 0.5) out.gems.push({ x: this.x, y: moverTop + 1.5, z: cz - dist });
    const exitTop = clamp(moverTop + this.pick([0, 0, 1]), 1.8, 13.5);
    this.endAt(out, this.x, exitTop, (cz - dist - 1.6) - this.rand(1.4, 1.9), this.rand(7, 8), 7);
  }

  seg_bounce(out, d) {
    if (this.y > 10.8) return this.seg_hops(out, d);
    const padX = this.x, padZ = this.zEdge - 1.6, padTop = this.y + 0.35;
    const power = this.rand(24, 26), boost = this.rand(9, 11.5);
    const rise = Math.min(this.rand(2.4, 3.4), 13.5 - this.y);
    const targetTop = this.y + rise;
    out.platforms.push({ t: 'bounce', x: padX, y: padTop, z: padZ, w: 2.4, d: 2.4, h: 0.35, power, dir: [0, -1], boost });
    // Landing maths: descending-branch flight time to targetTop, then horizontal
    // travel with air-control pulling speed toward walk (7) / sprint (9.8).
    const disc = Math.max(1, power * power - 64 * (targetTop - padTop));
    const tFly = (power + Math.sqrt(disc)) / 32;
    const walkDist = 7 * tFly + (boost - 7) * 0.18;
    const sprintDist = 9.8 * tFly + Math.max(0, boost - 9.8) * 0.18;
    const midDist = (walkDist + sprintDist) / 2;
    const depth = clamp(sprintDist - walkDist + 5.5, 7.5, 10);
    const w = this.rand(6.5, 8);
    const cz = padZ - midDist;
    out.platforms.push({ t: 'static', x: padX, y: targetTop, z: cz, w, d: depth, h: 1.4 });
    if (this.rng() < 0.7) out.gems.push({ x: padX, y: padTop + (power * power) / 64 - 1.2, z: padZ - walkDist * 0.55 });
    this.setAnchor(padX, targetTop, cz - depth / 2, w);
  }

  seg_vanish(out, d) {
    const count = d > 0.45 ? 3 : 2;
    const size = 2.6, period = 6;
    let px = this.x, py = this.y, pz = this.zEdge;
    for (let i = 0; i < count; i++) {
      const gapE = i === 0 ? this.rand(1.5, 2.0) : this.rand(1.6, 2.1);
      const cz = pz - gapE - size / 2;
      const cx = clamp(px + this.rand(-0.9, 0.9), -8.8, 8.8);
      const top = clamp(py + (i > 0 && this.rng() < 0.4 ? 0.3 : 0), 1.8, 13.5);
      // Phase offsets chain feasibly: each platform turns solid well before the
      // previous one vanishes (solid windows overlap generously).
      out.platforms.push({ t: 'vanish', x: cx, y: top, z: cz, w: size, d: size, h: 0.7, period, phase: (period - i * 1.5) % period });
      if (i === 1 && this.rng() < 0.5) out.gems.push({ x: cx, y: top + 1.3, z: cz });
      px = cx; py = top; pz = cz - size / 2;
    }
    this.endAt(out, clamp(px + this.rand(-1, 1), -8.5, 8.5), clamp(py + this.pick([0, 0.5]), 1.8, 13.5), pz - this.rand(1.6, 2.1), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_sweeper(out, d) {
    const w = this.rand(8.5, 9.5), dep = this.rand(7, 8);
    const top = clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5);
    const cx = clamp(this.x + this.rand(-1, 1), -6.5, 6.5);
    const south = this.zEdge - this.rand(1.2, 1.9);
    const cz = this.island(out, cx, top, south, w, dep);
    out.hazards.push({
      t: 'sweeper', x: cx, y: top, z: cz, w: 0.45, d: dep - 0.8, axis: 'x',
      dist: this.rand(1.5, 2.0), speed: this.rand(0.9, 1.15) + d * 0.4, phase: this.rand(0, 6.28),
    });
    this.setAnchor(cx, top, cz - dep / 2, w);
  }

  seg_spinner(out, d) {
    const w = this.rand(8.5, 9.5), dep = this.rand(7, 8);
    const top = clamp(this.y + this.pick([0, 0.5]), 1.8, 13.5);
    const cx = clamp(this.x + this.rand(-1, 1), -6.5, 6.5);
    const south = this.zEdge - this.rand(1.2, 1.9);
    const cz = this.island(out, cx, top, south, w, dep);
    out.platforms.push({ t: 'static', x: cx, y: top + 1.1, z: cz, w: 0.6, d: 0.6, h: 1.1 });
    out.hazards.push({
      t: 'spinner', x: cx, y: top, z: cz, length: w - 3.2,
      speed: this.rand(0.8, 1.1) + d * 0.8, phase: this.rand(0, 6.28),
    });
    this.setAnchor(cx, top, cz - dep / 2, w);
  }

  seg_firebeam(out, d) {
    const beamW = 2.2, len = this.rand(11, 15) - d * 2, top = this.y;
    const cz = this.zEdge - len / 2;
    out.platforms.push({ t: 'static', x: this.x, y: top, z: cz, w: beamW, d: len, h: 1.0 });
    const laneA = this.zEdge - len * 0.3, laneB = this.zEdge - len * 0.72;
    const interval = Math.max(2.6, 3.1 - d * 0.5);
    out.hazards.push({ t: 'shooter', x: this.x - 3.6, y: top + 1.3, z: laneA, dir: [1, 0], speed: 8, interval, phase: this.rand(0, 2), range: 8 });
    out.hazards.push({ t: 'shooter', x: this.x + 3.6, y: top + 1.3, z: laneB, dir: [-1, 0], speed: 8, interval, phase: this.rand(2, 4), range: 8 });
    const midZ = (laneA + laneB) / 2;
    // Refuge pads touch the beam edges (no overlap) midway between the fire lanes.
    out.platforms.push({ t: 'static', x: this.x - (beamW / 2 + 1.3), y: top, z: midZ, w: 2.6, d: 2.6, h: 1.0 });
    out.platforms.push({ t: 'static', x: this.x + (beamW / 2 + 1.3), y: top, z: midZ, w: 2.6, d: 2.6, h: 1.0 });
    if (this.rng() < 0.6) out.gems.push({ x: this.x, y: top + 1.3, z: midZ });
    this.endAt(out, this.x, top, this.zEdge - len - this.rand(1.5, 2.0), 7, 7);
  }

  seg_pendulum(out, d) {
    const w = this.rand(8.5, 9.5), dep = this.rand(7.5, 8.5);
    const top = clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5);
    const cx = clamp(this.x + this.rand(-1, 1), -6, 6);
    const cz = this.island(out, cx, top, this.zEdge - this.rand(1.3, 1.9), w, dep);
    [-1, 1].forEach(s => out.platforms.push({ t: 'static', x: cx + s * 3.4, y: top + 5.5, z: cz, w: 0.7, d: 0.7, h: 5.5 }));
    out.hazards.push({
      t: 'pendulum', x: cx, y: top, z: cz, length: 4.3,
      amp: this.rand(0.75, 0.9), speed: this.rand(0.9, 1.2) + d * 0.5, phase: this.rand(0, 6.28),
    });
    if (this.rng() < 0.5) out.gems.push({ x: cx, y: top + 1.2, z: cz - dep / 2 + 1.2 });
    this.setAnchor(cx, top, cz - dep / 2, w);
  }

  seg_dropper(out, d) {
    const w = this.rand(9, 10), dep = this.rand(8.5, 9.5);
    const top = clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5);
    const cx = clamp(this.x + this.rand(-1, 1), -6.5, 6.5);
    const cz = this.island(out, cx, top, this.zEdge - this.rand(1.3, 1.9), w, dep);
    const spots = [[-2, -1.2], [2.2, 1.4]];
    if (this.rng() < 0.5) spots.forEach(s => { s[0] *= -1; });
    const count = d > 0.4 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      out.hazards.push({
        t: 'dropper', x: cx + spots[i][0], y: top, z: cz + spots[i][1],
        period: Math.max(4, this.rand(5, 6.5) - d * 1.2), phase: i * 2.3 + this.rand(0, 1),
      });
    }
    if (this.rng() < 0.5) out.gems.push({ x: cx - (w / 2 - 1), y: top + 1.2, z: cz + dep / 2 - 1.2 });
    this.setAnchor(cx, top, cz - dep / 2, w);
  }

  seg_belt(out, d) {
    const len = this.rand(11, 14) - d * 1.5, w = 2.5;
    const cz = this.zEdge - len / 2; // touching anchor edge, belt pushes you back south (+z)
    out.platforms.push({ t: 'belt', x: this.x, y: this.y, z: cz, w, d: len, h: 1.0, dir: [0, 1], speed: this.rand(1.9, 2.4) + d * 1.1 });
    if (this.rng() < 0.4) out.gems.push({ x: this.x, y: this.y + 1.25, z: cz });
    this.endAt(out, clamp(this.x + this.rand(-1, 1), -8.5, 8.5), clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5), this.zEdge - len - this.rand(1.6, 2.1), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_pulse(out, d) {
    const count = d > 0.5 ? 4 : 3;
    const size = 3.3;
    let px = this.x, py = this.y, pz = this.zEdge;
    for (let i = 0; i < count; i++) {
      const cz = pz - this.rand(1.7, 2.1) - size / 2;
      const nx = clamp(px + this.rand(-0.6, 0.6), -8.8, 8.8);
      const top = clamp(py + this.pick([-0.3, 0, 0, 0.3]), 1.8, 13.5);
      // Even at minimum scale (0.55) the centre footprint is 1.8m wide — always landable.
      out.platforms.push({ t: 'pulse', x: nx, y: top, z: cz, w: size, d: size, h: 0.9, period: 3.4, phase: i * 1.15, minScale: 0.55 });
      if (i === 1 && this.rng() < 0.5) out.gems.push({ x: nx, y: top + 1.3, z: cz });
      px = nx; py = top; pz = cz - size / 2;
    }
    this.endAt(out, clamp(px + this.rand(-1, 1), -8.5, 8.5), clamp(py + this.pick([0, 0.5]), 1.8, 13.5), pz - this.rand(1.6, 2.0), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_orbit(out, d) {
    const pivotX = clamp(this.x + this.rand(-2, 2), -6, 6);
    const pivotZ = this.zEdge - 8.5;
    const top = clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5);
    const radius = 4.5, omega = this.rand(3.4, 4.3) / radius;
    out.platforms.push({
      t: 'move', x: pivotX, y: top, z: pivotZ, w: 3.1, d: 3.1, h: 0.8,
      axis: 'circle', radius, speed: omega, phase: this.rand(0, 6.28),
    });
    if (this.rng() < 0.5) out.gems.push({ x: pivotX, y: top + 1.5, z: pivotZ - radius });
    const exitTop = clamp(top + this.pick([0, 0, 1]), 1.8, 13.5);
    this.endAt(out, clamp(pivotX + this.rand(-1.5, 1.5), -8.5, 8.5), exitTop, (pivotZ - radius - 1.55) - this.rand(1.5, 2.0), this.rand(6.5, 8), this.rand(6.5, 7.5));
  }

  seg_dash(out, d) {
    const padX = this.x, padZ = this.zEdge - 1.8;
    out.platforms.push({ t: 'dash', x: padX, y: this.y + 0.3, z: padZ, w: 2.4, d: 2.4, h: 0.3, dir: [0, -1], speed: 15, vy: 7 });
    if (this.rng() < 0.6) out.gems.push({ x: padX, y: this.y + 2.4, z: padZ - 3.4 });
    const top = clamp(this.y + this.pick([0, 0, 0.5]), 1.8, 13.5);
    this.endAt(out, padX, top, padZ - 5.6, this.rand(7, 8), this.rand(7, 8));
  }

  seg_rest(out, d) {
    const w = this.rand(8.5, 9.5), dep = this.rand(7.5, 8.5);
    const top = clamp(this.y + this.pick([0, 0.5, -0.5]), 1.8, 13.5);
    const cx = clamp(this.x + this.rand(-1.5, 1.5), -6.5, 6.5);
    const cz = this.island(out, cx, top, this.zEdge - this.rand(1.4, 2.0), w, dep);
    out.checkpoints.push({ x: cx - (w / 2 - 0.9), y: top, z: cz + dep / 2 - 1.2 });
    out.gems.push({ x: cx + (w / 2 - 0.9), y: top + 1.2, z: cz });
    this.setAnchor(cx, top, cz - dep / 2, w);
  }
}

// ---------- chunk-streaming runtime (same interface as LevelRuntime) ----------
export class EndlessRuntime {
  constructor(scene, seed, opts = {}) {
    this.scene = scene;
    this.speedMul = opts.speedMul ?? 1;
    this.gen = new EndlessGenerator(seed, opts.genOffset ?? 0);
    this.seedBase = seed % 100000;
    this.chunks = [];
    this.colliders = []; this.gems = []; this.checkpoints = []; this.hazards = []; this.fireballs = [];
    this.portal = null;
    this.sinkStanding = null;
    this.focusPos = null;        // set by main: live player position vector
    this.respawnPointRef = null; // set by main: live respawn vector (never prune its chunk)
    this.chunkIdx = 0;
    this.buildNextChunk();
    this.ensureAhead();
  }

  buildNextChunk() {
    const specs = this.gen.generateChunk(6);
    const def = {
      platforms: specs.platforms, gems: specs.gems, hazards: specs.hazards,
      checkpoints: specs.checkpoints, signs: [], portal: null,
      decor: {
        minX: -48, maxX: 48, minZ: specs.minZ - 4, maxZ: specs.maxZ + 4,
        clearX: [-13.5, 13.5], clearZ: [specs.minZ - 5, specs.maxZ + 5],
        count: 24,
        volcanoList: [
          [-58, specs.midZ - 35, 34], [60, specs.midZ - 5, 30],
          [-64, specs.midZ + 28, 27], [66, specs.midZ + 55, 25],
        ],
      },
    };
    const rt = new LevelRuntime(this.scene, def, this.seedBase + this.chunkIdx * 17 + 5, { speedMul: this.speedMul });
    for (const col of rt.colliders) {
      if (col.kind === 'sink') col.onCreak = () => {
        if (this.focusPos && this.onCreakCb && this.focusPos.distanceTo(col.group.position) < 16) this.onCreakCb();
      };
    }
    this.chunks.push({ rt, minZ: specs.minZ, maxZ: specs.maxZ });
    this.chunkIdx++;
    this.refreshMerged();
  }

  ensureAhead() {
    const pz = this.focusPos ? this.focusPos.z : 26;
    let guard = 0;
    while (this.gen.zEdge > pz - 170 && guard++ < 10) this.buildNextChunk();
  }

  prune() {
    if (!this.focusPos) return;
    const pz = this.focusPos.z;
    let changed = false;
    this.chunks = this.chunks.filter(ch => {
      const behind = pz < ch.minZ - 50; // player is >50m PAST the chunk's north edge: whole chunk is behind
      const hasRespawn = this.respawnPointRef &&
        this.respawnPointRef.z <= ch.maxZ + 1 && this.respawnPointRef.z >= ch.minZ - 1;
      if (behind && !hasRespawn) { ch.rt.dispose(this.scene); changed = true; return false; }
      return true;
    });
    if (changed) this.refreshMerged();
  }

  refreshMerged() {
    this.colliders = []; this.gems = []; this.checkpoints = []; this.hazards = [];
    for (const ch of this.chunks) {
      this.colliders.push(...ch.rt.colliders);
      this.gems.push(...ch.rt.gems);
      this.checkpoints.push(...ch.rt.checkpoints);
      this.hazards.push(...ch.rt.hazards);
    }
  }

  update(dt, t, hooks = {}) {
    this.ensureAhead();
    this.prune();
    const si = this.sinkStanding;
    for (const ch of this.chunks) {
      ch.rt.sinkStanding = (si && ch.rt.colliders.includes(si)) ? si : null;
      ch.rt.update(dt, t, hooks);
    }
    this.fireballs = [];
    for (const ch of this.chunks) this.fireballs.push(...ch.rt.fireballs);
  }

  dispose(scene) {
    for (const ch of this.chunks) ch.rt.dispose(scene);
    this.chunks = [];
    this.colliders = []; this.gems = []; this.checkpoints = []; this.hazards = []; this.fireballs = [];
  }
}
