import * as THREE from 'three';
import { buildSky, buildLava, buildLights, Embers, LevelRuntime } from './world.js';
import { EndlessRuntime } from './generator.js';
import { sfx } from './audio.js';

// ---------------- constants ----------------
const P_R = 0.35, P_H = 1.72, STEP_H = 0.55;
const GRAV = 32, JUMP_V = 13.5, WALK_V = 7, SPRINT_V = 9.8;
const LAVA_Y = 0;
const $ = id => document.getElementById(id);

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
$('game-container').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x2a0f06, 42, 175);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 600);
camera.position.set(0, 10, 38);

const sky = buildSky(scene, { skyTop: 0x1c1033, skyBot: 0x8a2f08 });
const lava = buildLava(scene, { fog: 0x2a0f06 });
const lights = buildLights(scene);
const embers = new Embers(scene);

// ---------------- player character ----------------
function buildPlayer() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xf2c79b, roughness: 0.7 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0xe8641c, roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2e5f6e, roughness: 0.85 });
  const bootM = new THREE.MeshStandardMaterial({ color: 0x4a2f1a, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.6 });
  const mk = (geo, material, x, y, z, parent) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = true; (parent || g).add(m); return m;
  };
  // legs (pivot at hip)
  const mkLeg = sx => {
    const hip = new THREE.Group(); hip.position.set(0.17 * sx, 0.92, 0); g.add(hip);
    mk(new THREE.BoxGeometry(0.24, 0.72, 0.26), pants, 0, -0.36, 0, hip);
    mk(new THREE.BoxGeometry(0.26, 0.18, 0.4), bootM, 0, -0.78, 0.06, hip);
    return hip;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  // torso
  const torso = new THREE.Group(); torso.position.y = 0.92; g.add(torso);
  mk(new THREE.CylinderGeometry(0.33, 0.42, 0.72, 10), jacket, 0, 0.36, 0, torso);
  mk(new THREE.BoxGeometry(0.72, 0.16, 0.72), bootM, 0, 0.08, 0, torso); // belt
  mk(new THREE.TorusGeometry(0.3, 0.09, 8, 16), new THREE.MeshStandardMaterial({ color: 0xc22e2e, roughness: 0.8 }), 0, 0.74, 0, torso).rotation.x = Math.PI / 2; // scarf
  // backpack
  mk(new THREE.BoxGeometry(0.5, 0.62, 0.26), new THREE.MeshStandardMaterial({ color: 0x2e8f86, roughness: 0.85 }), 0, 0.38, -0.42, torso);
  const roll = mk(new THREE.CylinderGeometry(0.13, 0.13, 0.56, 8), new THREE.MeshStandardMaterial({ color: 0xc9a44a, roughness: 0.9 }), 0, 0.78, -0.42, torso);
  roll.rotation.z = Math.PI / 2;
  // arms (pivot at shoulder)
  const mkArm = sx => {
    const sh = new THREE.Group(); sh.position.set(0.46 * sx, 0.66, 0); torso.add(sh);
    mk(new THREE.BoxGeometry(0.2, 0.62, 0.22), jacket, 0, -0.28, 0, sh);
    mk(new THREE.SphereGeometry(0.13, 10, 8), skin, 0, -0.62, 0, sh);
    return sh;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  // head  (model faces +Z)
  const head = new THREE.Group(); head.position.y = 1.0; torso.add(head);
  mk(new THREE.SphereGeometry(0.34, 18, 14), skin, 0, 0.18, 0, head);
  mk(new THREE.SphereGeometry(0.075, 8, 8), dark, -0.12, 0.22, 0.3, head);
  mk(new THREE.SphereGeometry(0.075, 8, 8), dark, 0.12, 0.22, 0.3, head);
  const brim = mk(new THREE.CylinderGeometry(0.52, 0.55, 0.07, 16), new THREE.MeshStandardMaterial({ color: 0xb07f3c, roughness: 0.9 }), 0, 0.42, 0, head);
  mk(new THREE.CylinderGeometry(0.3, 0.34, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0xc99a52, roughness: 0.9 }), 0, 0.58, 0, head);
  mk(new THREE.TorusGeometry(0.34, 0.05, 8, 16), new THREE.MeshStandardMaterial({ color: 0x7a4a1e, roughness: 0.9 }), 0, 0.46, 0, head).rotation.x = Math.PI / 2;
  return { group: g, legL, legR, armL, armR, torso, head };
}
const playerMesh = buildPlayer();
scene.add(playerMesh.group);

// ---------------- particle bursts ----------------
const burstGeo = new THREE.TetrahedronGeometry(0.1);
const bursts = [];
function spawnBurst(pos, color = 0xffa040, count = 16, speed = 3.4) {
  const g = new THREE.Group(); g.position.copy(pos);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true });
  const parts = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(burstGeo, m);
    const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 - 0.2, (Math.random() - 0.5) * 2).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
    parts.push({ mesh, v });
    g.add(mesh);
  }
  scene.add(g);
  bursts.push({ g, m, parts, life: 0, dur: 0.65 });
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.life += dt;
    for (const p of b.parts) { p.v.y -= 7 * dt; p.mesh.position.addScaledVector(p.v, dt); p.mesh.rotation.x += dt * 7; p.mesh.rotation.y += dt * 5; }
    b.m.opacity = Math.max(0, 1 - b.life / b.dur);
    if (b.life >= b.dur) { scene.remove(b.g); b.m.dispose(); bursts.splice(i, 1); }
  }
}

// ---------------- game state ----------------
let state = 'menu'; // menu | playing | paused | complete
let runtime = null, levelDef = null;
let levelTime = 0, menuTime = 0;
let deaths = 0, gemsGot = 0;
let respawnPoint = new THREE.Vector3();
let camYaw = 0, camPitch = 0.38;
const vel = new THREE.Vector3();
const pos = playerMesh.group.position;
let groundedCol = null, prevGroundedCol = null;
let coyote = 0, jumpBuffer = 0, jumpHeld = false, jumpCutDone = true;
let lastBounceAt = -10, calcWasGrounded = false, walkPhase = 0, faceYaw = Math.PI;
let invulnUntil = 0; // hazards can't kill while levelTime < this (post-respawn grace)
let maxDist = 0, nextMilestone = 150;
let streak = 1, lastGemAt = -99, scoreGems = 0;
let dashTime = 0, lastDashAt = -10;
const dashDirV = new THREE.Vector3();
let shakeAmt = 0, stepAcc = 0;
let bannerTimeout = null;

const keys = new Set();
const touchMove = { x: 0, y: 0, active: false };
let touchSprint = false;

function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
}
// Difficulty modes: speedMul scales every mover/hazard/sinker in the world;
// genOffset shifts the generator's difficulty curve.
const DIFFS = {
  chill: { label: 'Chill', emoji: '🟢', speedMul: 0.75, genOffset: -0.3 },
  classic: { label: 'Classic', emoji: '🟡', speedMul: 1, genOffset: 0 },
  inferno: { label: 'Inferno', emoji: '🔴', speedMul: 1.45, genOffset: 0.35 },
};
let diffKey = (() => { try { const v = localStorage.getItem('lavaLeapDifficulty'); return DIFFS[v] ? v : 'classic'; } catch { return 'classic'; } })();
let currentDiff = DIFFS.classic;
function selectDifficulty(key) {
  if (!DIFFS[key]) return;
  diffKey = key;
  try { localStorage.setItem('lavaLeapDifficulty', key); } catch {}
  document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('sel', b.dataset.diff === key));
}

// ---------------- backdrop (menu background) ----------------
function loadBackdrop() {
  if (runtime) runtime.dispose(scene);
  for (let i = bursts.length - 1; i >= 0; i--) { scene.remove(bursts[i].g); bursts[i].m.dispose(); }
  bursts.length = 0;
  levelDef = { name: 'Infinite', emoji: '♾️' };
  runtime = new EndlessRuntime(scene, 1337, { speedMul: 1, genOffset: 0 });
  runtime.focusPos = pos;
  runtime.onCreakCb = () => sfx.sinkCreak();
  respawnPoint.set(0, 2, 26);
  runtime.respawnPointRef = respawnPoint;
  pos.set(0, 2, 26); vel.set(0, 0, 0);
  groundedCol = prevGroundedCol = null; runtime.sinkStanding = null;
  invulnUntil = 0; dashTime = 0;
  if (deathTimer) { clearTimeout(deathTimer); deathTimer = null; }
  dying = false;
  faceYaw = Math.PI;
  playerMesh.group.rotation.y = faceYaw;
  levelTime = 0;
}

function startEndless(seed) {
  sfx.ensure();
  if (runtime) runtime.dispose(scene);
  for (let i = bursts.length - 1; i >= 0; i--) { scene.remove(bursts[i].g); bursts[i].m.dispose(); }
  bursts.length = 0;
  currentDiff = DIFFS[diffKey];
  levelDef = { name: 'Infinite', emoji: '♾️' };
  scene.fog.color.set(0x2a0f06); scene.fog.near = 42; scene.fog.far = 180;
  sky.material.uniforms.top.value.set(0x1c1033);
  sky.material.uniforms.bot.value.set(0x8a2f08);
  lava.material.uniforms.uFog.value.set(0x2a0f06);
  runtime = new EndlessRuntime(scene, seed ?? ((Math.random() * 1e9) | 0), { speedMul: currentDiff.speedMul, genOffset: currentDiff.genOffset });
  runtime.focusPos = pos;
  runtime.onCreakCb = () => sfx.sinkCreak();
  respawnPoint.set(0, 2, 26);
  runtime.respawnPointRef = respawnPoint;
  pos.set(0, 2, 26); vel.set(0, 0, 0);
  groundedCol = prevGroundedCol = null; runtime.sinkStanding = null;
  lastBounceAt = -10; coyote = 0; jumpBuffer = 0; invulnUntil = 1.0;
  if (deathTimer) { clearTimeout(deathTimer); deathTimer = null; }
  dying = false;
  faceYaw = Math.PI;
  camYaw = 0; camPitch = 0.38;
  playerMesh.group.rotation.y = faceYaw;
  camPosSmooth.set(0, 8, 36); camTarget.set(0, 3, 24);
  levelTime = 0; deaths = 0; gemsGot = 0; maxDist = 0; nextMilestone = 150;
  streak = 1; lastGemAt = -99; scoreGems = 0; dashTime = 0; lastDashAt = -10; shakeAmt = 0; stepAcc = 0;
  $('hud-streak').classList.add('hidden');
  lastHudTime = ''; lastHudDist = '';
  state = 'playing';
  $('menu').classList.add('hidden');
  $('pause-menu').classList.add('hidden');
  $('complete-menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (isTouch) $('touch-controls').classList.remove('hidden');
  updateHudStatic();
  showBanner('♾️ Infinite · ' + currentDiff.emoji + ' ' + currentDiff.label + ' — how far can you get?', 3000);
  sfx.startMusic();
  lockPointer();
}

function endRun() {
  state = 'complete';
  sfx.win();
  const score = Math.floor(maxDist) + scoreGems;
  $('complete-title').textContent = '♾️ Run Complete!';
  $('complete-subtitle').textContent = 'You travelled ' + Math.floor(maxDist) + 'm into the infinite volcano · ' + currentDiff.emoji + ' ' + currentDiff.label + '.';
  $('complete-stats').innerHTML =
    '<div class="stat-box"><div class="v">' + Math.floor(maxDist) + 'm</div><div class="k">Distance</div></div>' +
    '<div class="stat-box"><div class="v">💎 ' + gemsGot + '</div><div class="k">Gems</div></div>' +
    '<div class="stat-box"><div class="v">💀 ' + deaths + '</div><div class="k">Deaths</div></div>' +
    '<div class="stat-box"><div class="v">' + fmtTime(levelTime) + '</div><div class="k">Time</div></div>';
  $('new-best').textContent = 'Score: ' + score + '  (distance + gem streak points)';
  $('btn-replay').textContent = '↻  New infinite run';
  $('complete-menu').classList.remove('hidden');
  $('pause-menu').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('touch-controls').classList.add('hidden');
  document.exitPointerLock && document.exitPointerLock();
}

function goMenu() {
  state = 'menu';
  $('hud').classList.add('hidden');
  $('touch-controls').classList.add('hidden');
  $('pause-menu').classList.add('hidden');
  $('complete-menu').classList.add('hidden');
  $('menu').classList.remove('hidden');
  document.exitPointerLock && document.exitPointerLock();
  loadBackdrop(); // scenic endless backdrop behind the menu
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  $('pause-menu').classList.remove('hidden');
  $('btn-quit-pause').textContent = '🏁  End run';
  document.exitPointerLock && document.exitPointerLock();
}
function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  $('pause-menu').classList.add('hidden');
  lockPointer();
}

// ---------------- HUD ----------------
function updateHudStatic(popGems = false) {
  $('hud-level').textContent = '♾️ Infinite · ' + currentDiff.emoji + ' ' + currentDiff.label;
  const g = $('hud-gems');
  g.textContent = '💎 ' + gemsGot;
  if (popGems) { g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop'); }
  $('hud-dist').classList.remove('hidden');
  $('hud-deaths').textContent = '💀 ' + deaths;
}
function showBanner(text, dur = 2400) {
  const b = $('banner');
  b.textContent = text; b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => b.classList.add('hidden'), dur);
}


// ---------------- player physics ----------------
function playerBox(p) {
  return {
    min: new THREE.Vector3(p.x - P_R, p.y, p.z - P_R),
    max: new THREE.Vector3(p.x + P_R, p.y + P_H, p.z + P_R),
  };
}
function overlaps(col, p) {
  const c = col.group.position, h = col.half;
  return p.x + P_R > c.x - h.x && p.x - P_R < c.x + h.x &&
         p.y + P_H > c.y - h.y && p.y < c.y + h.y &&
         p.z + P_R > c.z - h.z && p.z - P_R < c.z + h.z;
}
function wouldCollideAt(y) {
  const test = new THREE.Vector3(pos.x, y, pos.z);
  for (const col of runtime.colliders) if (col.solid && overlaps(col, test)) return true;
  return false;
}
function moveAxis(axis, amount) {
  pos[axis] += amount;
  for (const col of runtime.colliders) {
    if (!col.solid) continue;
    if (!overlaps(col, pos)) continue;
    const c = col.group.position, h = col.half;
    if (axis === 'y') {
      if (amount <= 0) { pos.y = c.y + h.y; groundedCol = col; vel.y = 0; }
      else { pos.y = c.y - h.y - P_H; vel.y = 0; }
    } else {
      const rise = (c.y + h.y) - pos.y;
      if (rise > 0 && rise <= STEP_H && vel.y <= 2.5 && !wouldCollideAt(c.y + h.y + 0.001)) {
        pos.y = c.y + h.y; // auto-step up stairs / ledges
        groundedCol = col;
      } else if (amount > 0.000001) pos[axis] = c[axis] - h[axis] - P_R;
      else if (amount < -0.000001) pos[axis] = c[axis] + h[axis] + P_R;
      else {
        // Overlap with ~zero movement on this axis (e.g. carried into a wall by a
        // moving platform): push out along the axis of least penetration.
        const ox = Math.min(pos.x + P_R - (c.x - h.x), (c.x + h.x) - (pos.x - P_R));
        const oz = Math.min(pos.z + P_R - (c.z - h.z), (c.z + h.z) - (pos.z - P_R));
        if (ox < oz) pos.x = pos.x < c.x ? c.x - h.x - P_R : c.x + h.x + P_R;
        else pos.z = pos.z < c.z ? c.z - h.z - P_R : c.z + h.z + P_R;
      }
    }
  }
}

let dying = false, deathTimer = null;
function die(cause) {
  if (dying) return;
  dying = true;
  deaths++; updateHudStatic();
  streak = 1; $('hud-streak').classList.add('hidden');
  shakeAmt = Math.max(shakeAmt, 0.25);
  if (cause === 'lava') sfx.lavaSplash(); else sfx.death();
  spawnBurst(new THREE.Vector3(pos.x, pos.y + 1, pos.z), 0xff6a1a, 24, 4.5);
  $('flash').classList.add('on');
  setTimeout(() => $('flash').classList.remove('on'), 220);
  $('fade').classList.add('on');
  deathTimer = setTimeout(() => {
    pos.copy(respawnPoint); vel.set(0, 0, 0);
    groundedCol = prevGroundedCol = null;
    if (runtime) runtime.sinkStanding = null;
    camYaw = levelDef.camYaw || 0; camPitch = 0.38;
    invulnUntil = levelTime + 2.0; // grace window so a hazard at/near spawn can't chain-kill
    $('fade').classList.remove('on');
    dying = false;
  }, 260);
}
function respawnManual() {
  pos.copy(respawnPoint); vel.set(0, 0, 0);
  groundedCol = prevGroundedCol = null;
  invulnUntil = levelTime + 2.0;
  if (runtime) runtime.sinkStanding = null;
}

function stepGame(dt) {
  levelTime += dt;
  runtime.sinkStanding = (prevGroundedCol && prevGroundedCol.kind === 'sink') ? prevGroundedCol : null;
  runtime.update(dt, levelTime, {
    onShoot: p => { if (!p || pos.distanceTo(p) < 38) sfx.fireball(); },
    onImpact: p => {
      if (pos.distanceTo(p) < 14) {
        sfx.thud();
        shakeAmt = Math.max(shakeAmt, 0.16);
        spawnBurst(new THREE.Vector3(p.x, p.y - 0.4, p.z), 0xc9a06a, 14, 3);
      }
    },
  });

  // carried by moving / sinking / belt platform we stood on last frame
  if (prevGroundedCol && (prevGroundedCol.kind === 'move' || prevGroundedCol.kind === 'sink' || prevGroundedCol.kind === 'belt')) {
    pos.add(prevGroundedCol.delta);
  }

  // ---- input direction (camera relative) ----
  const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
  const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
  const wish = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) wish.add(fwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) wish.sub(fwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) wish.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) wish.sub(right);
  if (touchMove.active) { wish.addScaledVector(fwd, -touchMove.y); wish.addScaledVector(right, touchMove.x); }
  if (wish.lengthSq() > 1) wish.normalize();
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint;
  const speed = sprint ? SPRINT_V : WALK_V;

  const sub = Math.max(1, Math.ceil(dt / (1 / 90)));
  const sdt = dt / sub;
  calcWasGrounded = !!groundedCol;
  let vyBefore = vel.y;

  for (let s = 0; s < sub; s++) {
    // horizontal velocity approach (skipped while dashing: velocity is locked)
    if (dashTime <= 0) {
      const accel = groundedCol ? 14 : 5;
      const k = 1 - Math.exp(-accel * sdt);
      vel.x += (wish.x * speed - vel.x) * k;
      vel.z += (wish.z * speed - vel.z) * k;
    }

    // jump (buffered + coyote)
    if (jumpBuffer > 0 && (groundedCol || coyote > 0)) {
      vel.y = JUMP_V; groundedCol = null; coyote = 0; jumpBuffer = 0; jumpCutDone = false;
      sfx.jump();
      playerMesh.group.scale.set(0.88, 1.16, 0.88);
    }

    vel.y -= GRAV * sdt;
    if (vel.y < -42) vel.y = -42;
    vyBefore = vel.y;
    const wasGround = groundedCol;
    groundedCol = null;
    moveAxis('x', vel.x * sdt);
    moveAxis('z', vel.z * sdt);
    moveAxis('y', vel.y * sdt);
    if (groundedCol && !wasGround && vyBefore < -7) {
      sfx.land();
      playerMesh.group.scale.set(1.14, 0.78, 1.14);
      if (vyBefore < -11) {
        spawnBurst(new THREE.Vector3(pos.x, pos.y + 0.15, pos.z), 0xc9a06a, 8, 1.8);
        shakeAmt = Math.max(shakeAmt, 0.07);
      }
    }
    if (groundedCol) coyote = 0.12; else coyote -= sdt;
  }

  jumpBuffer -= dt;
  if (dashTime > 0) dashTime -= dt;
  if (dashTime > 0 && Math.floor(levelTime * 60) % 3 === 0) {
    spawnBurst(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), 0x54e0ff, 3, 0.9);
  }

  // ---- bounce pads ----
  if (groundedCol && groundedCol.kind === 'bounce' && levelTime - lastBounceAt > 0.4) {
    lastBounceAt = levelTime;
    const bcol = groundedCol;
    const sp = bcol.spec;
    vel.y = sp.power || 22;
    const d = sp.dir || [0, -1], b = sp.boost || 8;
    vel.x = d[0] * b; vel.z = d[1] * b;
    groundedCol = null; coyote = 0; jumpCutDone = false;
    bcol.foam = 1;
    sfx.bounce();
    playerMesh.group.scale.set(0.85, 1.22, 0.85);
    spawnBurst(new THREE.Vector3(pos.x, pos.y + 0.3, pos.z), 0xffb03c, 12, 3);
  }

  // ---- dash pads ----
  if (groundedCol && groundedCol.kind === 'dash' && levelTime - lastDashAt > 0.5) {
    lastDashAt = levelTime;
    const dcol = groundedCol;
    const sp = dcol.spec;
    const d = sp.dir || [0, -1];
    dashDirV.set(d[0], 0, d[1]).normalize();
    vel.set(dashDirV.x * (sp.speed || 15), sp.vy ?? 7, dashDirV.z * (sp.speed || 15));
    dashTime = 0.5;
    groundedCol = null; coyote = 0; jumpCutDone = false;
    dcol.foam = 1;
    sfx.dash();
    spawnBurst(new THREE.Vector3(pos.x, pos.y + 0.4, pos.z), 0x54e0ff, 16, 3.5);
    shakeAmt = Math.max(shakeAmt, 0.06);
  }

  // ---- interactions ----
  if (pos.y < LAVA_Y + 0.28) { die('lava'); }
  else {
    // hazards
    const pc = new THREE.Vector3(pos.x, pos.y + 0.9, pos.z);
    let killed = false;
    if (levelTime >= invulnUntil) for (const hz of runtime.hazards) {
      if (hz.kind === 'spinner') {
        const a = (hz.armAngle !== undefined ? hz.armAngle : levelTime * hz.speed + hz.phase);
        const dir = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
        const rel = new THREE.Vector3(pos.x - hz.center.x, 0, pos.z - hz.center.z);
        const u = rel.dot(dir);
        const perp = rel.clone().addScaledVector(dir, -u).length();
        if (Math.abs(u) < hz.length / 2 + P_R && perp < 0.3 + P_R && pos.y < hz.center.y + 0.28 && pos.y + P_H > hz.center.y - 0.28) { die('spinner'); killed = true; break; }
      } else if (hz.kind === 'sweeper') {
        const s = hz.spec;
        if (Math.abs(pos.x - hz.barPos.x) < s.w / 2 + P_R && Math.abs(pos.z - hz.barPos.z) < s.d / 2 + P_R &&
            pos.y < hz.barPos.y + 0.45 && pos.y + P_H > hz.barPos.y - 0.45) { die('sweeper'); killed = true; break; }
      } else if (hz.kind === 'shooter') {
        for (const fb of runtime.fireballs) {
          if (fb.active && pc.distanceTo(fb.pos) < 0.88) { die('fireball'); killed = true; break; }
        }
        if (killed) break;
      } else if (hz.kind === 'pendulum') {
        const seg = new THREE.Vector3().subVectors(hz.ballPos, hz.pivotPos);
        const rel = new THREE.Vector3().subVectors(pc, hz.pivotPos);
        const tt = THREE.MathUtils.clamp(rel.dot(seg) / seg.lengthSq(), 0, 1);
        const closest = hz.pivotPos.clone().addScaledVector(seg, tt);
        if (pc.distanceTo(hz.ballPos) < 1.15 || pc.distanceTo(closest) < 0.5) { die('pendulum'); killed = true; break; }
      } else if (hz.kind === 'dropper') {
        if (hz.lethal && pc.distanceTo(hz.rockPos) < 1.3) { die('dropper'); killed = true; break; }
      }
    }
    if (!killed) {
      // gems (magnetised within 2.6m; quick streaks multiply points)
      for (const gm of runtime.gems) {
        if (gm.collected) continue;
        const gd = pc.distanceTo(gm.pos);
        if (gd < 2.6) gm.magnet = true;
        if (gm.magnet) {
          gm.pos.lerp(pc, 1 - Math.exp(-10 * dt));
          gm.group.position.copy(gm.pos);
        }
        if (gd < 1.05) {
          gm.collected = true; gm.group.visible = false;
          gemsGot++;
          streak = (levelTime - lastGemAt < 3.5) ? streak + 1 : 1;
          lastGemAt = levelTime;
          scoreGems += 50 * streak;
          updateHudStatic(true); sfx.gem(streak);
          const stEl = $('hud-streak');
          if (streak >= 2) { stEl.textContent = '🔥 ×' + streak + ' streak'; stEl.classList.remove('hidden'); }
          spawnBurst(gm.pos.clone(), streak >= 4 ? 0xffd23c : 0x54e0ff, 14, 3);
        }
      }
      // checkpoints
      for (const cp of runtime.checkpoints) {
        const dx = pos.x - cp.pos.x, dz = pos.z - cp.pos.z;
        if (dx * dx + dz * dz < 5.3 && Math.abs(pos.y - cp.pos.y) < 2.2 && cp.activate()) {
          respawnPoint.copy(cp.pos);
          sfx.checkpoint();
          showBanner('🚩 Checkpoint!', 1600);
          spawnBurst(new THREE.Vector3(cp.pos.x, cp.pos.y + 2.4, cp.pos.z), 0x2ee07f, 20, 4);
        }
      }
    }
  }

  prevGroundedCol = groundedCol;
  updateHudDynamic();
}

let lastHudTime = '', lastHudDist = '';
function updateHudDynamic() {
  const s = '⏱ ' + fmtTime(levelTime);
  if (s !== lastHudTime) { lastHudTime = s; $('hud-time').textContent = s; }
  const dist = Math.max(0, Math.floor(26 - pos.z));
  if (dist > maxDist) maxDist = dist;
  const ds = '🏃 ' + Math.floor(maxDist) + 'm';
  if (ds !== lastHudDist) { lastHudDist = ds; $('hud-dist').textContent = ds; }
  if (maxDist >= nextMilestone) {
    showBanner('🏁 ' + nextMilestone + 'm!', 1800);
    sfx.milestone();
    nextMilestone += 150;
  }
  if (streak >= 2 && levelTime - lastGemAt > 3.5) {
    streak = 1;
    $('hud-streak').classList.add('hidden');
  }
}

// ---------------- animation ----------------
function animatePlayer(dt, t) {
  // blink while invulnerable after respawn
  playerMesh.group.visible = !(state === 'playing' && levelTime < invulnUntil && Math.floor(t * 9) % 2 === 0);
  const speedH = Math.hypot(vel.x, vel.z);
  const g = playerMesh.group;
  // squash recovery
  const s = g.scale;
  s.x += (1 - s.x) * Math.min(1, dt * 9);
  s.y += (1 - s.y) * Math.min(1, dt * 9);
  s.z += (1 - s.z) * Math.min(1, dt * 9);

  if (state === 'playing' || state === 'paused' || state === 'complete') {
    if (speedH > 0.6) {
      const ty = Math.atan2(vel.x, vel.z);
      let d = ty - faceYaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      faceYaw += d * Math.min(1, dt * 12);
    }
    g.rotation.y = faceYaw;
  }

  const grounded = !!groundedCol || state === 'menu';
  const amp = THREE.MathUtils.clamp(speedH / WALK_V, 0, 1.3);
  if (grounded && speedH > 0.4) walkPhase += dt * speedH * 1.9;
  if (state === 'playing' && grounded && speedH > 0.6) {
    stepAcc += speedH * dt;
    if (stepAcc > 2.3) { stepAcc = 0; sfx.step(); }
  }
  const sw = Math.sin(walkPhase) * 0.75 * amp;
  const airL = !grounded ? 0.55 : 0, airR = !grounded ? -0.35 : 0;
  playerMesh.legL.rotation.x += ((grounded ? sw : airL) - playerMesh.legL.rotation.x) * Math.min(1, dt * 14);
  playerMesh.legR.rotation.x += ((grounded ? -sw : airR) - playerMesh.legR.rotation.x) * Math.min(1, dt * 14);
  playerMesh.armL.rotation.x += ((grounded ? -sw * 0.85 : -2.4) - playerMesh.armL.rotation.x) * Math.min(1, dt * 12);
  playerMesh.armR.rotation.x += ((grounded ? sw * 0.85 : -2.0) - playerMesh.armR.rotation.x) * Math.min(1, dt * 12);
  playerMesh.armL.rotation.z = grounded ? 0.12 : 0.55;
  playerMesh.armR.rotation.z = grounded ? -0.12 : -0.55;
  const bob = grounded && speedH > 0.4 ? Math.abs(Math.sin(walkPhase)) * 0.08 : Math.sin(t * 2.1) * 0.025;
  playerMesh.torso.position.y = 0.92 + bob;
  playerMesh.head.rotation.y = Math.sin(t * 0.7) * (state === 'menu' ? 0.5 : 0.12);
}

// ---------------- camera ----------------
const camTarget = new THREE.Vector3();
const camPosSmooth = new THREE.Vector3(0, 10, 40);
function updateCamera(dt, t) {
  if (state === 'menu') {
    const c = respawnPoint;
    const a = t * 0.1;
    const target = new THREE.Vector3(c.x, c.y + 1.6, c.z);
    const desired = new THREE.Vector3(c.x + Math.sin(a) * 15, c.y + 6.5 + Math.sin(t * 0.23) * 1.5, c.z + Math.cos(a) * 15);
    camPosSmooth.lerp(desired, 1 - Math.exp(-2.2 * dt));
    camTarget.lerp(target, 1 - Math.exp(-3 * dt));
    camera.position.copy(camPosSmooth);
    camera.lookAt(camTarget);
    return;
  }
  const focus = new THREE.Vector3(pos.x, pos.y + 1.6, pos.z);
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  const off = new THREE.Vector3(Math.sin(camYaw) * cp, sp, Math.cos(camYaw) * cp).multiplyScalar(7.6);
  const desired = focus.clone().add(off);
  if (desired.y < LAVA_Y + 0.7) desired.y = LAVA_Y + 0.7;
  const k = 1 - Math.exp(-14 * dt);
  camPosSmooth.lerp(desired, k);
  camTarget.lerp(focus, 1 - Math.exp(-18 * dt));
  camera.position.copy(camPosSmooth);
  camera.lookAt(camTarget);
  if (shakeAmt > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shakeAmt;
    camera.position.y += (Math.random() - 0.5) * shakeAmt;
  }
}

// ---------------- input ----------------
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
function lockPointer() {
  if (isTouch) return;
  try {
    const p = renderer.domElement.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch { /* drag look fallback still works */ }
}
let hadLock = false;
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'playing' && !isTouch) {
    // user pressed Esc — but only pause if we HAD lock (avoid instant pause when lock fails on start)
    if (hadLock) pauseGame();
  }
  hadLock = !!document.pointerLockElement;
});

let dragging = false, lastPX = 0, lastPY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  if (state !== 'playing') return;
  dragging = true; lastPX = e.clientX; lastPY = e.clientY;
  if (!document.pointerLockElement && e.pointerType === 'mouse') lockPointer();
});
window.addEventListener('pointerup', () => dragging = false);
window.addEventListener('mousemove', e => {
  const locked = !!document.pointerLockElement;
  if (!locked && !dragging) return;
  if (state !== 'playing') return;
  const sens = locked ? 0.0022 : 0.004;
  camYaw -= e.movementX * sens;
  camPitch += e.movementY * sens;
  camPitch = THREE.MathUtils.clamp(camPitch, -0.22, 1.15);
});
renderer.domElement.addEventListener('touchmove', e => {
  if (state !== 'playing') return;
  for (const t of e.changedTouches) {
    if (t.clientX > innerWidth * 0.4) {
      if (t.__lx !== undefined) {
        camYaw -= (t.clientX - t.__lx) * 0.006;
        camPitch += (t.clientY - t.__ly) * 0.006;
        camPitch = THREE.MathUtils.clamp(camPitch, -0.22, 1.15);
      }
      t.__lx = t.clientX; t.__ly = t.clientY;
    }
  }
}, { passive: true });

window.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { jumpBuffer = 0.15; jumpHeld = true; } }
  keys.add(e.code);
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP') { if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame(); }
  if (e.code === 'KeyR' && state === 'playing') respawnManual();
});
window.addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space') {
    jumpHeld = false;
    if (vel.y > 5.5 && !jumpCutDone) { vel.y = 5.5; jumpCutDone = true; }
  }
});
window.addEventListener('blur', () => { keys.clear(); if (state === 'playing') pauseGame(); });

// touch joystick
const joy = $('joystick'), knob = $('joystick-knob');
let joyId = null;
function joyHandle(e) {
  const r = joy.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const len = Math.hypot(dx, dy), max = 46;
  if (len > max) { dx = dx / len * max; dy = dy / len * max; }
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  touchMove.x = dx / max; touchMove.y = dy / max; touchMove.active = true;
}
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyHandle(e); e.preventDefault(); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyHandle(e); });
const joyEnd = e => { if (e.pointerId === joyId) { joyId = null; touchMove.x = touchMove.y = 0; touchMove.active = false; knob.style.transform = ''; } };
joy.addEventListener('pointerup', joyEnd);
joy.addEventListener('pointercancel', joyEnd);
const btnJump = $('btn-touch-jump');
btnJump.addEventListener('pointerdown', e => { e.preventDefault(); jumpBuffer = 0.15; jumpHeld = true; sfx.ensure(); });
btnJump.addEventListener('pointerup', () => { jumpHeld = false; if (vel.y > 5.5 && !jumpCutDone) { vel.y = 5.5; jumpCutDone = true; } });
$('btn-touch-sprint').addEventListener('pointerdown', e => { e.preventDefault(); touchSprint = !touchSprint; e.target.style.background = touchSprint ? 'rgba(0,200,240,.8)' : ''; });

// ---------------- buttons ----------------
function toggleMute() {
  sfx.ensure();
  sfx.setMuted(!sfx.muted);
  $('btn-sound').textContent = sfx.muted ? '🔇' : '🔊';
}
$('btn-play').addEventListener('click', () => { sfx.click(); startEndless(); });
document.querySelectorAll('.diff-btn').forEach(b => b.addEventListener('click', () => { selectDifficulty(b.dataset.diff); sfx.click(); }));
$('btn-resume').addEventListener('click', () => { sfx.click(); resumeGame(); });
$('btn-restart').addEventListener('click', () => { sfx.click(); startEndless(); });
$('btn-quit-pause').addEventListener('click', () => { sfx.click(); endRun(); });
$('btn-replay').addEventListener('click', () => { sfx.click(); startEndless(); });
$('btn-quit-complete').addEventListener('click', () => { sfx.click(); goMenu(); });
$('btn-sound').addEventListener('click', toggleMute);
$('btn-pause').addEventListener('click', () => { sfx.click(); pauseGame(); });

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------- main loop ----------------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (state === 'playing') {
    stepGame(dt);
  } else if (state === 'menu') {
    menuTime += dt;
    levelTime = menuTime;
    runtime.sinkStanding = null;
    runtime.update(dt, menuTime, {});
  } else if (state === 'complete') {
    levelTime += dt;
    runtime.sinkStanding = null;
    runtime.update(dt, levelTime, {});
  }

  animatePlayer(dt, t);
  updateBursts(dt);
  embers.update(dt, pos, t);
  lava.material.uniforms.uTime.value = t;
  // lava plane follows player (snapped, pattern is world-space so no swimming)
  lava.position.x = Math.round(pos.x / 10) * 10;
  lava.position.z = Math.round(pos.z / 10) * 10 - 20;
  // lights follow player — snapped to a 0.1m grid so shadow texels don't swim/shimmer
  const sx = Math.round(pos.x * 10) / 10, sy = Math.round(pos.y * 10) / 10, sz = Math.round(pos.z * 10) / 10;
  lights.sun.position.set(sx - 22, sy + 34, sz + 16);
  lights.sun.target.position.set(sx, sy, sz);
  lights.sun.target.updateMatrixWorld();
  lights.glow.position.set(pos.x, Math.max(1.3, pos.y - 2.8), pos.z);
  lights.glow.intensity = 26 + Math.sin(t * 7.3) * 1.2 + Math.sin(t * 13.7) * 0.7; // gentle: strong flicker looked like graphical glitching

  // speed FOV kick (sprint / dash) + shake decay
  const spdH = Math.hypot(vel.x, vel.z);
  const targetFov = dashTime > 0 ? 74 : (spdH > 8.5 ? 70 : 65);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
    camera.updateProjectionMatrix();
  }
  shakeAmt *= Math.exp(-5 * dt);

  updateCamera(dt, t);
  renderer.render(scene, camera);
}

// ---------------- boot ----------------
// Small debug/testing handle (also fun to poke from devtools).
window.__lavaLeap = {
  playerPos: pos, vel, startEndless, sfx, selectDifficulty,
  get state() { return state; },
  get levelTime() { return levelTime; },
  get deaths() { return deaths; },
  get gemsGot() { return gemsGot; },
  get groundedKind() { return groundedCol ? groundedCol.kind : null; },
  get invulnerable() { return levelTime < invulnUntil; },
  get difficulty() { return diffKey; },
  get streak() { return streak; },
  get scoreGems() { return scoreGems; },
  get maxDist() { return maxDist; },
  get runtime() { return runtime; },
  get levelDef() { return levelDef; },
  get camYaw() { return camYaw; },
  teleport(x, y, z) { pos.set(x, y, z); vel.set(0, 0, 0); groundedCol = prevGroundedCol = null; },
  // Deterministic physics stepping for tests / devtools tinkering (bypasses rAF).
  runFrames(n, dt = 1 / 60) { for (let i = 0; i < n; i++) { if (state === 'playing') stepGame(dt); } },
  setCam(yaw, pitch) { camYaw = yaw; if (pitch !== undefined) camPitch = pitch; },
};
loadBackdrop();
selectDifficulty(diffKey);
camPosSmooth.set(14, 10, 38);
camTarget.set(0, 3, 22);
animate();
