import * as THREE from 'three';

// ---------- helpers ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.95, metalness: opts.metal ?? 0.05, flatShading: opts.flat ?? false, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1 });
  matCache.set(key, m);
  return m;
}
function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function coneDown(r, hgt, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 6), material);
  m.rotation.x = Math.PI; m.position.set(x, y, z); m.castShadow = true;
  return m;
}
const TOP_COLS = [0x9a8468, 0x8a7460, 0xa89070, 0x7d6a58, 0xb09468];
const BODY_COLS = [0x5a4636, 0x4e3b30, 0x63503e, 0x554133];
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];

// ---------- environment ----------
export function buildSky(scene, level) {
  const geo = new THREE.SphereGeometry(420, 24, 14);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(level.skyTop) }, bot: { value: new THREE.Color(level.skyBot) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 bot; void main(){ float h = clamp(normalize(vP).y * 1.4 + 0.25, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, pow(h, 0.7)), 1.0); }',
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(0, 0, -40);
  scene.add(mesh);
  return mesh;
}

export function buildLava(scene, level) {
  const geo = new THREE.PlaneGeometry(520, 520, 1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFog: { value: new THREE.Color(level.fog) },
    },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW; uniform float uTime; uniform vec3 uFog;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.55; for(int i=0;i<4;i++){ v += a*noise(p); p = p*2.03 + vec2(17.3, 9.1); a *= 0.5; } return v; }
      void main(){
        float dist = length(cameraPosition - vW);
        float farFade = smoothstep(22.0, 85.0, dist); // soften high-freq detail far away -> kills aliasing shimmer
        vec2 p = vW.xz * 0.16;
        float t = uTime * 0.06;
        float warp = fbm(p + vec2(t*1.4, -t));
        float n = fbm(p + warp * 1.6 + vec2(-t*2.0, t*1.2));
        float crust = smoothstep(0.38 - farFade*0.10, 0.62 + farFade*0.10, n);
        vec3 hot  = vec3(1.0, 0.82, 0.25);
        vec3 mid  = vec3(1.0, 0.38, 0.03);
        vec3 dark = vec3(0.16, 0.03, 0.01);
        vec3 col = mix(mid, hot, smoothstep(0.55, 0.85, n + warp*0.25));
        col = mix(col, dark*1.6, crust * 0.92);
        float pulse = 0.85 + 0.3 * sin(uTime*1.7 + n*22.0);
        col *= mix(pulse, 0.95, farFade * 0.75); // calmer pulsing at distance
        col = mix(col, mid, farFade * 0.35);
        col = mix(col, uFog, smoothstep(45.0, 160.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0, -40);
  scene.add(mesh);
  return mesh;
}

export function buildLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x40150a, 0.85);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0x8a4a30, 0.5);
  scene.add(amb);
  const sun = new THREE.DirectionalLight(0xffc98a, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
  sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.06; // kills shadow-acne striping/shimmer on flat tops
  scene.add(sun); scene.add(sun.target);
  const glow = new THREE.PointLight(0xff6a1a, 60, 42, 1.6);
  scene.add(glow);
  return { sun, glow };
}

export class Embers {
  constructor(scene, count = 320) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count);
    const rng = mulberry32(777);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (rng() - 0.5) * 70;
      this.pos[i * 3 + 1] = rng() * 20;
      this.pos[i * 3 + 2] = -40 + (rng() - 0.5) * 70;
      this.vel[i] = 0.6 + rng() * 1.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const pc = document.createElement('canvas'); pc.width = pc.height = 64;
    const pctx = pc.getContext('2d');
    const grad = pctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = grad; pctx.fillRect(0, 0, 64, 64);
    const ptex = new THREE.CanvasTexture(pc);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffa040, size: 0.22, map: ptex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  update(dt, focus, t) {
    const p = this.pos, v = this.vel;
    for (let i = 0; i < this.count; i++) {
      const j = i * 3;
      p[j + 1] += v[i] * dt;
      p[j] += Math.sin(t * 1.3 + i * 1.7) * dt * 0.7;
      // wrap around the focus point
      if (p[j + 1] > focus.y + 16) p[j + 1] = Math.max(0.3, focus.y - 2);
      if (p[j] > focus.x + 35) p[j] -= 70; else if (p[j] < focus.x - 35) p[j] += 70;
      if (p[j + 2] > focus.z + 35) p[j + 2] -= 70; else if (p[j + 2] < focus.z - 35) p[j + 2] += 70;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------- platform mesh factories ----------
function makeStaticGroup(spec, rng) {
  const g = new THREE.Group();
  g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
  g.add(box(spec.w, spec.h, spec.d, mat(pick(BODY_COLS, rng), { flat: true })));
  // Slab top sits 3cm ABOVE the body top — coplanar faces would z-fight/flicker.
  const slab = box(spec.w * 0.96, 0.18, spec.d * 0.96, mat(pick(TOP_COLS, rng), {}), 0, spec.h / 2 - 0.09 + 0.03, 0);
  g.add(slab);
  const minSide = Math.min(spec.w, spec.d);
  if (!spec.stair && minSide >= 2.4 && spec.h <= 2.2) {
    g.add(coneDown(minSide * 0.4, 1.9, mat(pick(BODY_COLS, rng), { flat: true }), 0, -spec.h / 2 - 0.8, 0));
  }
  return g;
}

function makeSign(spec, disposables) {
  const g = new THREE.Group();
  g.position.set(spec.x, spec.y, spec.z);
  g.rotation.y = spec.ry || 0;
  const postM = mat(0x4a3421, {});
  [-1.25, 1.25].forEach(x => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.7, 6), postM);
    post.position.set(x, 0.85, 0); post.castShadow = true; g.add(post);
  });
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#2e1a0c'; c.fillRect(0, 0, 512, 256);
  c.strokeStyle = '#ff9a3c'; c.lineWidth = 10; c.strokeRect(10, 10, 492, 236);
  c.fillStyle = '#ffe2b8'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const lines = spec.text.split('\n');
  c.font = 'bold ' + (lines.length > 1 ? 52 : 60) + 'px Trebuchet MS, sans-serif';
  lines.forEach((ln, i) => c.fillText(ln, 256, 128 + (i - (lines.length - 1) / 2) * 68));
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  disposables.push(tex);
  const boardM = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
  disposables.push(boardM);
  const board = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.6, 0.08), boardM);
  board.position.set(0, 1.55, 0); board.castShadow = true;
  g.add(board);
  return g;
}

// soft radial glow sprite (fake bloom)
let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
function makeGlow(color, scale, opacity = 0.4) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(scale);
  return s;
}

// ---------- level runtime ----------
export class LevelRuntime {
  constructor(scene, levelDef, seed = 1, opts = {}) {
    this.speedMul = opts.speedMul ?? 1; // difficulty: scales hazard/platform speeds
    this.time = 0; // scaled hazard clock
    this.def = levelDef;
    this.group = new THREE.Group();
    this.colliders = [];   // {kind, mesh(group), half, solid, delta, spec, ...}
    this.gems = [];
    this.checkpoints = [];
    this.hazards = [];
    this.fireballs = [];
    this.sinkStanding = null; // set by main each frame
    this.portal = null;
    this.disposables = [];
    this.rng = mulberry32(seed * 1000 + 42);

    for (const spec of levelDef.platforms) this.buildPlatform(spec);
    for (const sp of levelDef.signs || []) this.group.add(makeSign(sp, this.disposables));
    for (const gm of levelDef.gems || []) this.buildGem(gm);
    for (const cpDef of levelDef.checkpoints || []) this.buildCheckpoint(cpDef);
    for (const hz of levelDef.hazards || []) this.buildHazard(hz);
    this.buildPortal(levelDef.portal);
    this.buildDecor(levelDef);
    scene.add(this.group);
  }

  dispose(scene) {
    scene.remove(this.group);
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const d of this.disposables) { if (d.dispose) d.dispose(); }
    this.disposables = [];
  }

  addCollider(kind, group, spec, extra = {}) {
    const col = {
      kind, group, spec, solid: true,
      half: new THREE.Vector3(spec.w / 2, spec.h / 2, spec.d / 2),
      delta: new THREE.Vector3(),
      prevPos: group.position.clone(),
      ...extra,
    };
    this.colliders.push(col);
    this.group.add(group);
    return col;
  }

  buildPlatform(spec) {
    const rng = this.rng;
    if (spec.t === 'static') {
      this.addCollider('static', makeStaticGroup(spec, rng), spec);
    } else if (spec.t === 'sink') {
      const g = new THREE.Group();
      const homeY = spec.y - spec.h / 2;
      g.position.set(spec.x, homeY, spec.z);
      const inner = new THREE.Group(); g.add(inner);
      const bodyM = mat(0x6b5a48, { flat: true });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.48, spec.w * 0.34, spec.h, 7), bodyM);
      body.castShadow = true; body.receiveShadow = true; inner.add(body);
      const topM = mat(0xa89070, {}).clone();
      this.disposables.push(topM);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.45, spec.w * 0.46, 0.16, 7), topM);
      top.position.y = spec.h / 2 - 0.08 + 0.03; top.receiveShadow = true; inner.add(top); // +3cm: avoid coplanar z-fighting
      inner.add(coneDown(spec.w * 0.3, 1.1, mat(0x4e3b30, { flat: true }), 0, -spec.h / 2 - 0.45, 0));
      inner.rotation.y = rng() * Math.PI;
      const col = this.addCollider('sink', g, spec, {
        homeCenterY: homeY, homeTopY: spec.y, depth: 0, standTimer: 0, leaveTimer: 0,
        state: 'idle', respawnTimer: 0, creakTimer: 0, inner, topM,
        sinkSpeed: spec.sinkSpeed ?? 0.5,
      });
      col.maxDepth = spec.y - 0 /*lava*/ + 0.45;
    } else if (spec.t === 'move') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      const bodyM = mat(0x4c4f5e, { metal: 0.35, flat: true });
      g.add(box(spec.w, spec.h, spec.d, bodyM));
      g.add(box(spec.w * 0.94, 0.16, spec.d * 0.94, mat(0x8b909e, { metal: 0.3 }), 0, spec.h / 2 - 0.08 + 0.03, 0)); // +3cm anti-z-fight
      const strip = box(spec.w + 0.1, 0.13, spec.d + 0.1, mat(0xff8a2a, { emissive: 0xff6a00, emissiveIntensity: 1.6, metal: 0.1 }), 0, spec.h / 2 - 0.3, 0);
      strip.castShadow = false; g.add(strip);
      const col = this.addCollider('move', g, spec, { basePos: g.position.clone() });
      col.axisVec = new THREE.Vector3(spec.axis === 'x' ? 1 : 0, spec.axis === 'y' ? 1 : 0, spec.axis === 'z' ? 1 : 0);
      if (spec.axis === 'circle') col.circle = { r: spec.radius ?? 4.5, speed: spec.speed, phase: spec.phase ?? 0 };
    } else if (spec.t === 'vanish') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      const bodyM = new THREE.MeshStandardMaterial({ color: 0x5e8a8a, roughness: 0.6, metalness: 0.2, emissive: 0x1d5f5f, emissiveIntensity: 0.7, transparent: true, flatShading: true });
      this.disposables.push(bodyM);
      const body = box(spec.w, spec.h, spec.d, bodyM); g.add(body);
      const capM = bodyM.clone(); this.disposables.push(capM);
      const cap = box(spec.w * 0.9, 0.14, spec.d * 0.9, capM, 0, spec.h / 2 - 0.07 + 0.03, 0); g.add(cap); // +3cm anti-z-fight
      for (let i = 0; i < 3; i++) {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), bodyM);
        shard.position.set((rng() - 0.5) * spec.w, -spec.h / 2 - 0.5 - rng() * 0.5, (rng() - 0.5) * spec.d);
        g.add(shard);
      }
      const col = this.addCollider('vanish', g, spec, { mats: [bodyM, capM], period: spec.period ?? 4, phase: spec.phase ?? 0 });
    } else if (spec.t === 'bounce') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      const baseM = mat(0x33303a, { metal: 0.4, flat: true });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.52, spec.w * 0.6, spec.h, 10), baseM);
      base.castShadow = true; base.receiveShadow = true; g.add(base);
      const padM = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5500, emissiveIntensity: 1.4, roughness: 0.5 });
      this.disposables.push(padM);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.44, spec.w * 0.44, 0.14, 12), padM);
      pad.position.y = spec.h / 2 - 0.07 + 0.03; pad.castShadow = true; g.add(pad); // +3cm anti-z-fight
      const ring = new THREE.Mesh(new THREE.TorusGeometry(spec.w * 0.3, 0.06, 8, 20), mat(0xffd23c, { emissive: 0xffb300, emissiveIntensity: 1.8 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = spec.h / 2 - 0.02; g.add(ring);
      const glow = makeGlow(0xff8a2a, 3.2, 0.32); glow.position.y = spec.h / 2 + 0.5; g.add(glow); this.disposables.push(glow.material);
      const col = this.addCollider('bounce', g, spec, { pad, padM, foam: 0 });
    } else if (spec.t === 'belt') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      g.add(box(spec.w, spec.h, spec.d, mat(0x4a4d58, { metal: 0.3, flat: true })));
      const cnv = document.createElement('canvas'); cnv.width = cnv.height = 128;
      const c2 = cnv.getContext('2d');
      c2.fillStyle = '#23232a'; c2.fillRect(0, 0, 128, 128);
      c2.strokeStyle = '#ff9a3c'; c2.lineWidth = 13; c2.lineCap = 'round'; c2.lineJoin = 'round';
      c2.beginPath(); c2.moveTo(16, 36); c2.lineTo(64, 90); c2.lineTo(112, 36); c2.stroke();
      c2.beginPath(); c2.moveTo(16, 84); c2.lineTo(64, 138); c2.lineTo(112, 84); c2.stroke();
      const tex = new THREE.CanvasTexture(cnv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const alongZ = Math.abs(spec.dir[1]) >= Math.abs(spec.dir[0]);
      tex.repeat.set(alongZ ? 1 : Math.max(1, Math.round(spec.w / 2)), alongZ ? Math.max(1, Math.round(spec.d / 2)) : 1);
      tex.anisotropy = 4;
      this.disposables.push(tex);
      const beltM = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, emissive: 0x180a00 });
      this.disposables.push(beltM);
      g.add(box(spec.w * 0.96, 0.14, spec.d * 0.96, beltM, 0, spec.h / 2 - 0.07 + 0.03, 0));
      const dirV = new THREE.Vector3(spec.dir[0], 0, spec.dir[1]).normalize();
      this.addCollider('belt', g, spec, { tex, beltVec: dirV, beltSpeed: spec.speed ?? 2.5 });
    } else if (spec.t === 'pulse') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      g.add(box(spec.w, spec.h, spec.d, mat(pick(BODY_COLS, rng), { flat: true })));
      g.add(box(spec.w * 0.96, 0.18, spec.d * 0.96, mat(pick(TOP_COLS, rng), {}), 0, spec.h / 2 - 0.09 + 0.03, 0));
      const strip = box(spec.w + 0.08, 0.12, spec.d + 0.08, mat(0x18e0c8, { emissive: 0x12b8a4, emissiveIntensity: 1.4, metal: 0.1 }), 0, spec.h / 2 - 0.32, 0);
      strip.castShadow = false; g.add(strip);
      this.addCollider('pulse', g, spec, {
        period: spec.period ?? 3.4, phase: spec.phase ?? 0, minScale: spec.minScale ?? 0.55,
        baseHalfX: spec.w / 2, baseHalfZ: spec.d / 2,
      });
    } else if (spec.t === 'dash') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y - spec.h / 2, spec.z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.52, spec.w * 0.6, spec.h, 10), mat(0x2a2f3a, { metal: 0.4, flat: true }));
      base.castShadow = true; base.receiveShadow = true; g.add(base);
      const padM = new THREE.MeshStandardMaterial({ color: 0x1ac8e8, emissive: 0x00a8cc, emissiveIntensity: 1.6, roughness: 0.5 });
      this.disposables.push(padM);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.44, spec.w * 0.44, 0.14, 12), padM);
      pad.position.y = spec.h / 2 - 0.07 + 0.03; pad.castShadow = true; g.add(pad);
      const chevM = mat(0xbdf6ff, { emissive: 0x54e0ff, emissiveIntensity: 1.8 });
      [-0.5, 0, 0.5].forEach(dz => {
        [-1, 1].forEach(s => {
          const ch = box(0.62, 0.06, 0.2, chevM, s * 0.3, spec.h / 2 + 0.05, dz);
          ch.rotation.y = s * 0.65; ch.castShadow = false; g.add(ch);
        });
      });
      const glow = makeGlow(0x35c8f2, 3.4, 0.4); glow.position.y = spec.h / 2 + 0.5; g.add(glow); this.disposables.push(glow.material);
      this.addCollider('dash', g, spec, { pad, padM, foam: 0 });
    } else {
      console.warn('unknown platform type', spec.t);
    }
  }

  buildGem(gm) {
    const g = new THREE.Group();
    g.position.set(gm.x, gm.y, gm.z);
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), mat(0x35d5f2, { emissive: 0x1299bb, emissiveIntensity: 1.5, metal: 0.3, flat: true }));
    m.castShadow = true;
    g.add(m);
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), mat(0xd8fbff, { emissive: 0x9beeff, emissiveIntensity: 2 }));
    g.add(inner);
    const glow = makeGlow(0x35d5f2, 1.9, 0.42); g.add(glow); this.disposables.push(glow.material);
    this.group.add(g);
    this.gems.push({ group: g, mesh: m, baseY: gm.y, pos: new THREE.Vector3(gm.x, gm.y, gm.z), collected: false, magnet: false, phase: this.rng() * 6.28 });
  }

  buildCheckpoint(def) {
    const g = new THREE.Group();
    g.position.set(def.x, def.y, def.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 0.4, 8), mat(0x6b5a48, { flat: true }));
    base.position.y = 0.2; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.9, 8), mat(0x8b909e, { metal: 0.6 }));
    pole.position.y = 1.65; pole.castShadow = true; g.add(pole);
    const flagM = new THREE.MeshStandardMaterial({ color: 0x9a4030, emissive: 0x551108, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.7 });
    this.disposables.push(flagM);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(1.25, -0.32); shape.lineTo(0, -0.64); shape.lineTo(0, 0);
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), flagM);
    flag.position.set(0.07, 3.0, 0); flag.castShadow = true; g.add(flag);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0xffd23c, { emissive: 0xffb300, emissiveIntensity: 1.2, metal: 0.6 }));
    tip.position.y = 3.15; g.add(tip);
    this.group.add(g);
    const cp = {
      group: g, flag, flagM, activated: false,
      pos: new THREE.Vector3(def.x, def.y, def.z),
      activate() {
        if (this.activated) return false;
        this.activated = true;
        flagM.color.set(0x2ee07f); flagM.emissive.set(0x0d7a3c); flagM.emissiveIntensity = 1.4;
        return true;
      },
      reset() {
        this.activated = false;
        flagM.color.set(0x9a4030); flagM.emissive.set(0x551108); flagM.emissiveIntensity = 0.6;
      },
    };
    this.checkpoints.push(cp);
  }

  buildHazard(spec) {
    if (spec.t === 'spinner') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.05, 8), mat(0x3a3f4a, { metal: 0.6, flat: true }));
      pole.position.y = 0.52; pole.castShadow = true; g.add(pole);
      const arm = new THREE.Group(); arm.position.y = 0.95; g.add(arm);
      const barM = mat(0xb03024, { emissive: 0xff2a00, emissiveIntensity: 0.9, metal: 0.3 });
      const bar = box(spec.length, 0.26, 0.42, barM); arm.add(bar);
      [-1, 1].forEach(s => {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), mat(0xff5a1a, { emissive: 0xff4400, emissiveIntensity: 1.6 }));
        ball.position.x = s * spec.length / 2; ball.castShadow = true; arm.add(ball);
        for (let i = 0; i < 4; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 6), mat(0x666c78, { metal: 0.7, flat: true }));
          const a = (i / 4) * Math.PI * 2;
          spike.position.set(s * spec.length / 2 + Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
          spike.rotation.z = -a + Math.PI / 2; spike.rotation.y = Math.PI / 2;
          arm.add(spike);
        }
      });
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mat(0x33383f, { metal: 0.7 }));
      arm.add(hub);
      this.group.add(g);
      this.hazards.push({ kind: 'spinner', spec, group: g, arm, center: new THREE.Vector3(spec.x, spec.y + 0.95, spec.z), length: spec.length, speed: spec.speed, phase: spec.phase ?? 0 });
    } else if (spec.t === 'sweeper') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);
      // rails
      const railM = mat(0x3a3f4a, { metal: 0.6 });
      const alongX = spec.axis === 'x';
      [-1, 1].forEach(s => {
        const rail = box(alongX ? spec.dist * 2 + 1 : spec.w + 0.4, 0.22, alongX ? spec.d + 0.4 : spec.dist * 2 + 1, railM, 0, 0.12, 0);
        rail.visible = false; // rails implied; keep group clean
        g.add(rail);
      });
      const barPos = new THREE.Vector3();
      const barM = mat(0xff4a12, { emissive: 0xff3300, emissiveIntensity: 1.5, rough: 0.4 });
      const bar = box(spec.w, 0.8, spec.d, barM, 0, 0.5, 0);
      const stripe = box(spec.w + 0.06, 0.22, spec.d + 0.06, mat(0xffd23c, { emissive: 0xffb300, emissiveIntensity: 1.2 }), 0, 0.5, 0);
      stripe.castShadow = false;
      const barGroup = new THREE.Group(); barGroup.add(bar); barGroup.add(stripe); g.add(barGroup);
      this.group.add(g);
      this.hazards.push({ kind: 'sweeper', spec, group: g, barGroup, barPos, speed: spec.speed, dist: spec.dist, phase: spec.phase ?? 0, base: new THREE.Vector3(spec.x, spec.y, spec.z) });
    } else if (spec.t === 'shooter') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);
      const dirV = new THREE.Vector3(spec.dir[0], 0, spec.dir[1]);
      // rock spire down into the lava
      const spireH = spec.y;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, spireH, 7), mat(0x4e3b30, { flat: true }));
      spire.rotation.x = Math.PI; spire.position.y = -spireH / 2 + 0.4; spire.castShadow = true; g.add(spire);
      const head = box(1.1, 1.0, 1.1, mat(0x5a4636, { flat: true }), 0, -0.1, 0); g.add(head);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.8, 10), mat(0x33383f, { metal: 0.7 }));
      nozzle.position.set(dirV.x * 0.75, 0, dirV.z * 0.75);
      nozzle.rotation.z = dirV.x ? -Math.PI / 2 : 0;
      nozzle.rotation.x = dirV.z ? Math.PI / 2 : 0;
      nozzle.castShadow = true; g.add(nozzle);
      const eyeM = new THREE.MeshStandardMaterial({ color: 0xffb300, emissive: 0xff8800, emissiveIntensity: 0.8, roughness: 0.4 });
      this.disposables.push(eyeM);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), eyeM);
      eye.position.set(dirV.x * 0.62, 0.18, dirV.z * 0.62); g.add(eye);
      const eyeGlow = makeGlow(0xff9a1a, 1.5, 0.45); eyeGlow.position.copy(eye.position); g.add(eyeGlow); this.disposables.push(eyeGlow.material);
      this.group.add(g);
      const hz = { kind: 'shooter', spec, group: g, eye, eyeM, dir: dirV, speed: spec.speed, interval: spec.interval, phase: spec.phase ?? 0, range: spec.range ?? 10, timer: -(spec.phase ?? 0), origin: new THREE.Vector3(spec.x + dirV.x * 1.1, spec.y, spec.z + dirV.z * 1.1) };
      this.hazards.push(hz);
    } else if (spec.t === 'pendulum') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);
      const L = spec.length ?? 4.3, pivotH = 5.5;
      [-1, 1].forEach(s => g.add(box(0.7, pivotH, 0.7, mat(0x5a4636, { flat: true }), s * 3.4, pivotH / 2, 0)));
      g.add(box(7.6, 0.6, 0.9, mat(0x3a3f4a, { metal: 0.5, flat: true }), 0, pivotH + 0.25, 0));
      const pivot = new THREE.Group(); pivot.position.set(0, pivotH, 0); g.add(pivot);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, L, 6), mat(0x22242a, { metal: 0.6 }));
      chain.position.y = -L / 2; chain.castShadow = true; pivot.add(chain);
      const ballG = new THREE.Group(); ballG.position.y = -L; pivot.add(ballG);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), mat(0x3a3f4a, { metal: 0.65, flat: true }));
      ball.castShadow = true; ballG.add(ball);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.1, 8, 20), mat(0xff5a1a, { emissive: 0xff4400, emissiveIntensity: 1.2, metal: 0.4 }));
      band.rotation.x = Math.PI / 2; ballG.add(band);
      const glow = makeGlow(0xff7a2a, 2.6, 0.32); ballG.add(glow); this.disposables.push(glow.material);
      this.group.add(g);
      this.hazards.push({
        kind: 'pendulum', spec, group: g, pivot, length: L,
        amp: spec.amp ?? 0.85, speed: spec.speed ?? 1, phase: spec.phase ?? 0, armAngle: 0,
        ballPos: new THREE.Vector3(spec.x, spec.y + pivotH - L, spec.z),
        pivotPos: new THREE.Vector3(spec.x, spec.y + pivotH, spec.z),
      });
    } else if (spec.t === 'dropper') {
      const g = new THREE.Group();
      g.position.set(spec.x, spec.y, spec.z);
      const shadowM = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
      this.disposables.push(shadowM);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20), shadowM);
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.05; g.add(shadow);
      const rockG = new THREE.Group(); g.add(rockG);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85), mat(0x6b5a48, { flat: true }));
      rock.castShadow = true; rockG.add(rock);
      const glow = makeGlow(0xff8a2a, 2.6, 0.22); rockG.add(glow); this.disposables.push(glow.material);
      const hoverY = spec.hoverY ?? 6.5;
      rockG.position.y = hoverY;
      this.group.add(g);
      this.hazards.push({
        kind: 'dropper', spec, group: g, rockG, shadow, shadowM, hoverY,
        rockPos: new THREE.Vector3(spec.x, spec.y + hoverY, spec.z),
        state: 'hover', stateT: -(spec.phase ?? 0), vy: 0,
        period: spec.period ?? 5.5, lethal: false,
      });
    }
  }

  spawnFireball(hz) {
    let fb = this.fireballs.find(f => !f.active);
    if (!fb) {
      const grp = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), mat(0xff6a1a, { emissive: 0xff4400, emissiveIntensity: 2.2 }));
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), mat(0xffe08a, { emissive: 0xffc93c, emissiveIntensity: 2.5 }));
      grp.add(outer); grp.add(inner);
      const glow = makeGlow(0xff8a2a, 2.4, 0.55); grp.add(glow); this.disposables.push(glow.material);
      grp.visible = false;
      this.group.add(grp);
      fb = { group: grp, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), travelled: 0, range: 10 };
      this.fireballs.push(fb);
    }
    fb.active = true; fb.group.visible = true;
    fb.pos.copy(hz.origin);
    fb.vel.copy(hz.dir).multiplyScalar(hz.speed * (this.speedMul ?? 1));
    fb.travelled = 0; fb.range = hz.range;
    fb.group.position.copy(fb.pos);
  }

  buildPortal(def) {
    if (!def) return;
    const g = new THREE.Group();
    g.position.set(def.x, def.y, def.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 0.5, 10), mat(0x6b5a48, { flat: true }));
    base.position.y = 0.25; base.receiveShadow = true; base.castShadow = true; g.add(base);
    const ringM = mat(0xffc93c, { emissive: 0xff9d00, emissiveIntensity: 1.3, metal: 0.5 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.2, 12, 36), ringM);
    ring.position.y = 2.1; ring.castShadow = true; g.add(ring);
    const discM = new THREE.MeshBasicMaterial({ color: 0x54ffe3, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    this.disposables.push(discM);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), discM);
    disc.position.y = 2.1; g.add(disc);
    const light = new THREE.PointLight(0x54ffe3, 30, 16, 1.8);
    light.position.y = 2.2; g.add(light);
    const orbiters = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat(0x9dfff2, { emissive: 0x54ffe3, emissiveIntensity: 2 }));
      g.add(s); orbiters.push(s);
    }
    this.group.add(g);
    this.portal = { group: g, ring, disc, discM, light, orbiters, pos: new THREE.Vector3(def.x, def.y + 2.1, def.z), basePos: new THREE.Vector3(def.x, def.y, def.z) };
  }

  buildDecor(levelDef) {
    const d = levelDef.decor; if (!d) return;
    const rng = this.rng;
    const nearCourse = (x, z) => x > d.clearX[0] - 2 && x < d.clearX[1] + 2 && z > d.clearZ[0] - 2 && z < d.clearZ[1] + 2;
    let placed = 0, tries = 0;
    const maxPlaced = d.count ?? 95;
    while (placed < maxPlaced && tries < 600) {
      tries++;
      const x = d.minX + rng() * (d.maxX - d.minX);
      const z = d.minZ + rng() * (d.maxZ - d.minZ);
      if (nearCourse(x, z)) continue;
      const h = 1.5 + rng() * 5.5;
      const dark = rng() < 0.12;
      const geo = rng() < 0.55
        ? new THREE.ConeGeometry(0.8 + rng() * 1.8, h, 6)
        : new THREE.DodecahedronGeometry(0.8 + rng() * 1.6);
      const m = new THREE.Mesh(geo, mat(dark ? 0x3a2c22 : pick(BODY_COLS, rng), { flat: true }));
      m.position.set(x, geo.type === 'ConeGeometry' ? h / 2 - 0.6 : h * 0.22, z);
      m.rotation.y = rng() * Math.PI * 2;
      m.rotation.z = (rng() - 0.5) * 0.25;
      this.group.add(m);
      placed++;
    }
    // distant volcano silhouettes
    const volcanoList = d.volcanoList || [[-70, -120, 42], [65, -110, 36], [-85, -30, 30], [80, -20, 26], [0, -150, 55]];
    volcanoList.forEach(([x, z, r]) => {
      const v = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.25, 8), mat(0x35231c, { flat: true }));
      v.position.set(x, r * 0.5, z);
      this.group.add(v);
      const glowTop = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.28, 8), mat(0xff6a1a, { emissive: 0xff4400, emissiveIntensity: 0.9, flat: true }));
      glowTop.position.set(x, r * 1.25 - r * 0.13, z);
      this.group.add(glowTop);
    });
  }

  // ---------- per-frame ----------
  update(dt, t, hooks = {}) {
    this.time += dt * this.speedMul;
    const T = this.time; // difficulty-scaled clock for movers/hazards
    const dtS = dt * this.speedMul;
    for (const col of this.colliders) {
      const grp = col.group;
      if (col.kind === 'move') {
        if (col.circle) {
          const th = T * col.circle.speed + col.circle.phase;
          grp.position.set(
            col.basePos.x + Math.sin(th) * col.circle.r,
            col.basePos.y,
            col.basePos.z + Math.cos(th) * col.circle.r);
        } else {
          const off = Math.sin(T * col.spec.speed + (col.spec.phase ?? 0)) * col.spec.dist;
          grp.position.copy(col.basePos).addScaledVector(col.axisVec, off);
        }
      } else if (col.kind === 'sink') {
        this.updateSink(col, dt, t, hooks);
      } else if (col.kind === 'vanish') {
        const cyc = ((T + col.phase) % col.period + col.period) % col.period;
        const visibleEnd = col.period * 0.62;
        const warnAt = visibleEnd - 0.65;
        if (cyc < warnAt) { col.solid = true; for (const m of col.mats) m.opacity = 1; }
        else if (cyc < visibleEnd) { col.solid = true; const o = (Math.sin(t * 34) > 0) ? 1 : 0.25; for (const m of col.mats) m.opacity = o; }
        else { col.solid = false; for (const m of col.mats) m.opacity = 0.13; }
      } else if (col.kind === 'belt') {
        const amt = dtS * col.beltSpeed * 0.32;
        if (Math.abs(col.beltVec.z) >= Math.abs(col.beltVec.x)) col.tex.offset.y += amt * col.beltVec.z;
        else col.tex.offset.x += amt * col.beltVec.x;
      } else if (col.kind === 'pulse') {
        const s = col.minScale + (1 - col.minScale) * (0.5 + 0.5 * Math.sin(T * (Math.PI * 2 / col.period) + col.phase));
        grp.scale.set(s, 1, s);
        col.half.x = col.baseHalfX * s;
        col.half.z = col.baseHalfZ * s;
      } else if (col.kind === 'bounce' || col.kind === 'dash') {
        if (col.foam > 0) {
          col.foam = Math.max(0, col.foam - dt * 3);
          const s = 1 + Math.sin(col.foam * Math.PI) * 0.25;
          col.pad.scale.set(s, 1 - Math.sin(col.foam * Math.PI) * 0.3, s);
          col.padM.emissiveIntensity = 1.4 + col.foam * 4;
        } else { col.pad.scale.set(1, 1, 1); col.padM.emissiveIntensity = 1.4 + Math.sin(t * 3) * 0.3; }
      }
      col.delta.copy(grp.position).sub(col.prevPos);
      col.prevPos.copy(grp.position);
      if (col.kind === 'belt') col.delta.copy(col.beltVec).multiplyScalar(col.beltSpeed * this.speedMul * dt);
    }

    for (const gem of this.gems) {
      if (gem.collected) continue;
      gem.mesh.rotation.y += dt * 2.6;
      if (!gem.magnet) {
        gem.group.position.y = gem.baseY + Math.sin(t * 2.2 + gem.phase) * 0.16;
        gem.pos.y = gem.group.position.y;
      }
    }
    for (const cp of this.checkpoints) {
      cp.flag.rotation.y = Math.sin(t * 3.2 + cp.pos.x) * 0.35;
    }
    for (const hz of this.hazards) {
      if (hz.kind === 'spinner') {
        hz.armAngle = T * hz.speed + hz.phase;
        hz.arm.rotation.y = hz.armAngle;
      } else if (hz.kind === 'sweeper') {
        const off = Math.sin(T * hz.speed + hz.phase) * hz.dist;
        if (hz.spec.axis === 'x') hz.barGroup.position.set(off, 0, 0); else hz.barGroup.position.set(0, 0, off);
        hz.barPos.set(hz.base.x + (hz.spec.axis === 'x' ? off : 0), hz.base.y + 0.5, hz.base.z + (hz.spec.axis === 'z' ? off : 0));
      } else if (hz.kind === 'pendulum') {
        const th = Math.sin(T * hz.speed + hz.phase) * hz.amp;
        hz.armAngle = th;
        hz.pivot.rotation.z = th;
        hz.ballPos.set(
          hz.spec.x + Math.sin(th) * hz.length,
          hz.spec.y + 5.5 - Math.cos(th) * hz.length,
          hz.spec.z);
      } else if (hz.kind === 'dropper') {
        hz.stateT += dtS;
        if (hz.state === 'hover') {
          hz.rockG.position.y = hz.hoverY + Math.sin(T * 2 + hz.spec.x) * 0.15;
          hz.shadowM.opacity = 0;
          if (hz.stateT >= hz.period * 0.5) { hz.state = 'warn'; hz.stateT = 0; }
        } else if (hz.state === 'warn') {
          const k = THREE.MathUtils.clamp(hz.stateT / (hz.period * 0.18), 0, 1);
          hz.rockG.position.x = (Math.random() - 0.5) * 0.09;
          hz.rockG.position.y = hz.hoverY;
          hz.shadow.scale.setScalar(0.6 + k * 0.55);
          hz.shadowM.opacity = 0.25 + k * 0.3;
          if (hz.stateT >= hz.period * 0.18) { hz.state = 'fall'; hz.stateT = 0; hz.vy = 0; hz.rockG.position.x = 0; }
        } else if (hz.state === 'fall') {
          hz.vy += 55 * dtS;
          hz.rockG.position.y -= hz.vy * dtS;
          if (hz.rockG.position.y <= 0.8) {
            hz.rockG.position.y = 0.8;
            hz.state = 'rest'; hz.stateT = 0;
            if (hooks.onImpact) hooks.onImpact(hz.rockPos);
          }
        } else if (hz.state === 'rest') {
          hz.shadowM.opacity = 0.45;
          if (hz.stateT >= hz.period * 0.25) { hz.state = 'fade'; hz.stateT = 0; }
        } else if (hz.state === 'fade') {
          const k = THREE.MathUtils.clamp(hz.stateT / 0.5, 0, 1);
          hz.rockG.scale.setScalar(Math.max(0.01, 1 - k));
          if (hz.stateT >= 0.5) { hz.state = 'hover'; hz.stateT = 0; hz.rockG.scale.setScalar(1); hz.rockG.position.y = hz.hoverY; }
        }
        hz.lethal = (hz.state === 'fall' || hz.state === 'rest');
        hz.rockPos.set(hz.spec.x, hz.spec.y + hz.rockG.position.y, hz.spec.z);
      } else if (hz.kind === 'shooter') {
        hz.timer += dtS;
        const cyc = ((hz.timer % hz.interval) + hz.interval) % hz.interval;
        const charging = cyc > hz.interval - 0.55;
        hz.eye.scale.setScalar(charging ? 1 + (cyc - (hz.interval - 0.55)) * 1.1 : 1);
        hz.eyeM.emissiveIntensity = charging ? 3.2 : 0.9;
        if (hz.lastCyc !== undefined && cyc < hz.lastCyc) { this.spawnFireball(hz); if (hooks.onShoot) hooks.onShoot(hz.origin); }
        hz.lastCyc = cyc;
      }
    }
    for (const fb of this.fireballs) {
      if (!fb.active) continue;
      fb.pos.addScaledVector(fb.vel, dt);
      fb.travelled += fb.vel.length() * dt;
      fb.group.position.copy(fb.pos);
      fb.group.rotation.y += dt * 6;
      if (fb.travelled > fb.range) { fb.active = false; fb.group.visible = false; }
    }
    if (this.portal) {
      const p = this.portal;
      p.ring.rotation.z = t * 0.7;
      p.discM.opacity = 0.24 + Math.sin(t * 2.6) * 0.1;
      p.light.intensity = 28 + Math.sin(t * 3.1) * 7;
      p.orbiters.forEach((s, i) => {
        const a = t * 1.8 + (i / p.orbiters.length) * Math.PI * 2;
        s.position.set(Math.cos(a) * 1.95, 2.1 + Math.sin(a * 1.3 + i) * 1.5, Math.sin(a) * 1.95);
      });
    }
  }

  updateSink(col, dt, t) {
    const stood = this.sinkStanding === col;
    const grp = col.group;
    if (stood) {
      col.standTimer += dt; col.leaveTimer = 0;
      col.creakTimer -= dt;
      if (col.creakTimer <= 0) { col.creakTimer = 0.4 + Math.random() * 0.5; if (col.onCreak) col.onCreak(); }
      if (col.standTimer > 0.55 && col.state !== 'sunk') {
        col.state = 'sinking';
        col.depth += dt * this.speedMul * col.sinkSpeed * (1 + col.depth * 0.65);
        if (col.depth >= col.maxDepth) { col.depth = col.maxDepth; col.state = 'sunk'; col.respawnTimer = 1.7; }
      }
    } else if (col.state === 'sunk') {
      col.respawnTimer -= dt;
      if (col.respawnTimer <= 0) { col.state = 'rising'; }
    } else if (col.state === 'rising') {
      col.depth -= dt * 1.9;
      if (col.depth <= 0) { col.depth = 0; col.state = 'idle'; col.standTimer = 0; }
    } else if (col.depth > 0) {
      col.leaveTimer += dt;
      col.standTimer = Math.max(0, col.standTimer - dt * 1.5);
      if (col.leaveTimer > 0.8) {
        col.depth -= dt * 0.85;
        if (col.depth <= 0) { col.depth = 0; col.standTimer = 0; col.state = 'idle'; }
      }
    } else {
      col.standTimer = 0; col.state = 'idle';
    }
    grp.position.y = col.homeCenterY - col.depth;
    // shake + warning glow on the inner visual so the collider stays clean
    const shaking = stood && col.standTimer > 0.3;
    col.inner.position.set(shaking ? (Math.random() - 0.5) * 0.05 : 0, 0, shaking ? (Math.random() - 0.5) * 0.05 : 0);
    const warn = THREE.MathUtils.clamp(col.depth / col.maxDepth, 0, 1);
    col.topM.emissive.setRGB(warn * 0.75, warn * 0.12, 0);
  }
}
