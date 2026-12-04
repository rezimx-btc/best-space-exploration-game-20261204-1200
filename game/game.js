// Starfall Survey — pilot a survey ship across the Kestrel Reach.
// A complete canvas space-exploration game: 9 named missions, 3 ships,
// 18 refits, fuel / hull / heat management, asteroid fields, solar flares,
// gravity wells, anomaly scanning, mining, rescue, graded dockings and a
// career log. Static files, no network, no external assets.
// Deterministic: all procedural content comes from seeded RNG (mulberry32);
// Math.random and wall-clock time never enter gameplay state.

'use strict';

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32). Every mission gets a fixed seed, so the same
// mission always generates the same asteroids, beacons and ore fields.
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

// ---------------------------------------------------------------------------
// Data: ships, refits, missions.
// ---------------------------------------------------------------------------
const SHIPS = [
  {
    id: 'kestrel', name: 'SSV Kestrel', role: 'Survey Cutter', cost: 0,
    desc: 'Balanced survey ship. The Reach workhorse: decent hull, honest thrust, roomy tanks.',
    hull: 100, fuel: 100, thrust: 150, turn: 3.4, cargo: 60, scanner: 220, color: '#7fd4ff',
  },
  {
    id: 'mule', name: 'SSV Mule', role: 'Heavy Miner', cost: 600,
    desc: 'Armoured hauler with a double mining laser and huge cargo bays. Slow, but it shrugs off rocks.',
    hull: 170, fuel: 120, thrust: 105, turn: 2.6, cargo: 140, scanner: 180, color: '#ffc46b',
  },
  {
    id: 'dart', name: 'SSV Dart', role: 'Fast Scout', cost: 900,
    desc: 'Feather-light interceptor. Blistering thrust and a long-range scanner, paper-thin hull.',
    hull: 65, fuel: 85, thrust: 230, turn: 4.6, cargo: 30, scanner: 320, color: '#ff8fb0',
  },
];

// 18 refits. Each: id, name, cost, slot, effect description, apply(stats).
const REFITS = [
  { id: 'tank2',   name: 'Fuel Tank Mk II',    cost: 150,  desc: '+40 max fuel',        apply: (s) => { s.fuel += 40; } },
  { id: 'tank3',   name: 'Fuel Tank Mk III',   cost: 320,  desc: '+60 max fuel',        apply: (s) => { s.fuel += 60; } },
  { id: 'hull2',   name: 'Hull Plating Mk II', cost: 180,  desc: '+40 max hull',        apply: (s) => { s.hull += 40; } },
  { id: 'hull3',   name: 'Ablative Armour',    cost: 380,  desc: '+70 max hull, -25% collision damage', apply: (s) => { s.hull += 70; s.armour = 0.25; } },
  { id: 'heat1',   name: 'Heat Sinks',         cost: 140,  desc: 'Heat builds 35% slower', apply: (s) => { s.heatRate *= 0.65; } },
  { id: 'heat2',   name: 'Radiator Fins',      cost: 300,  desc: 'Heat vents 2x faster',  apply: (s) => { s.heatVent *= 2; } },
  { id: 'ion1',    name: 'Ion Thrusters',      cost: 220,  desc: '+25% thrust',         apply: (s) => { s.thrust *= 1.25; } },
  { id: 'ion2',    name: 'Afterburner Coils',  cost: 420,  desc: '+45% thrust, +15% fuel burn', apply: (s) => { s.thrust *= 1.45; s.burn *= 1.15; } },
  { id: 'scan1',   name: 'Scanner Array',      cost: 160,  desc: '+80 scanner range',   apply: (s) => { s.scanner += 80; } },
  { id: 'scan2',   name: 'Deep-Scan Suite',    cost: 340,  desc: '+160 scanner range, anomalies ping twice as far', apply: (s) => { s.scanner += 160; } },
  { id: 'laser1',  name: 'Mining Laser Mk II', cost: 200,  desc: 'Mine 2x faster',       apply: (s) => { s.mineRate *= 2; } },
  { id: 'laser2',  name: 'Twin Cutter Array',  cost: 410,  desc: 'Mine 3x faster',       apply: (s) => { s.mineRate *= 3; } },
  { id: 'shield1', name: 'Deflector Shield',   cost: 260,  desc: 'Blocks the first 15 hull damage per hit', apply: (s) => { s.shield = 15; } },
  { id: 'cargo1',  name: 'Cargo Racks',        cost: 130,  desc: '+60 cargo capacity',  apply: (s) => { s.cargo += 60; } },
  { id: 'cargo2',  name: 'Ore Compressor',     cost: 290,  desc: '+120 cargo, ore worth +25%', apply: (s) => { s.cargo += 120; s.oreValue *= 1.25; } },
  { id: 'scoop1',  name: 'Fuel Scoop',         cost: 240,  desc: 'Flying through flare gas refuels slowly', apply: (s) => { s.scoop = true; } },
  { id: 'gyro1',   name: 'Gyro Stabiliser',    cost: 170,  desc: '+30% turn rate, steadier docking', apply: (s) => { s.turn *= 1.3; } },
  { id: 'auto1',   name: 'Auto-Dock Assist',   cost: 350,  desc: 'Docking speed limit forgiven by 40%', apply: (s) => { s.dockForgive = 1.4; } },
];

// Missions. type drives the objective generator; counts are exact.
// reward: credits on completion (before grade bonus).
const MISSIONS = [
  { id: 1, name: 'First Light', zone: 'Verdant Belt', type: 'survey', seed: 101,
    brief: 'Survey the Verdant Belt. Fly to each nav beacon and hold position until the scan locks.',
    counts: { beacons: 3 }, reward: 120, par: 150,
    hazards: 'Light asteroid drift. Mind your fuel.' },
  { id: 2, name: 'Ice Haul', zone: 'Frostbite Field', type: 'mine', seed: 202,
    brief: 'Mine 40 units of ice ore from the Frostbite Field, then dock at the depot.',
    counts: { ore: 40 }, reward: 200, par: 210,
    hazards: 'Dense ice rocks. Hold SPACE to mine.' },
  { id: 3, name: 'Distress Call', zone: 'SS Meridian', type: 'rescue', seed: 303,
    brief: 'The derelict SS Meridian is venting atmosphere. Recover 3 escape pods, then dock.',
    counts: { pods: 3 }, reward: 240, par: 200,
    hazards: 'Debris field. Pods drift — nudge gently.' },
  { id: 4, name: 'Stormfront', zone: 'Helios Corridor', type: 'scan', seed: 404,
    brief: 'Ride the Helios Corridor and scan 4 solar anomalies between flare bursts.',
    counts: { anomalies: 4 }, reward: 280, par: 230,
    hazards: 'Solar flares spike heat. Hide in shade.' },
  { id: 5, name: 'Relic Run', zone: 'The Hollow', type: 'salvage', seed: 505,
    brief: 'Salvage 3 relic caches from the dead station in The Hollow. Something massive pulls at your ship.',
    counts: { caches: 3 }, reward: 320, par: 240,
    hazards: 'Gravity well at the heart. Keep clear.' },
  { id: 6, name: 'Crystal Deep', zone: 'Shard Maze', type: 'mine', seed: 606,
    brief: 'Mine 60 units of shard crystal in the maze. Crystal pays triple — if you get out.',
    counts: { ore: 60 }, reward: 380, par: 260,
    hazards: 'Tight maze. Crystal ore pays 3x.' },
  { id: 7, name: 'Blackout Rescue', zone: 'Umbra Nebula', type: 'rescue', seed: 707,
    brief: 'Four crew are adrift in the Umbra Nebula, where sensors barely work. Bring them home.',
    counts: { pods: 4 }, reward: 420, par: 280,
    hazards: 'Sensors halved here. Trust your eyes.' },
  { id: 8, name: 'The Long Haul', zone: 'Outer Reaches', type: 'survey', seed: 808,
    brief: 'A long-range survey of the Outer Reaches: 5 beacons, one tank of fuel. Plan every burn.',
    counts: { beacons: 5 }, reward: 480, par: 300,
    hazards: 'No fuel depots. Coast — thrust is fuel.' },
  { id: 9, name: 'Heart of the Reach', zone: 'The Anomaly Core', type: 'scan', seed: 909,
    brief: 'Scan the Anomaly Core itself: 5 readings inside the storm, then dock at the relay.',
    counts: { anomalies: 5 }, reward: 600, par: 320,
    hazards: 'Flares, shear, rockfall. The final test.' },
];

// ---------------------------------------------------------------------------
// Career state (in-memory; survives across missions in one session).
// ---------------------------------------------------------------------------
const career = {
  credits: 0,
  shipId: 'kestrel',
  ownedShips: ['kestrel'],
  ownedRefits: [],
  completed: {},      // missionId -> best grade ('S'|'A'|'B'|'C')
  log: [],            // career log entries, newest first
  missionsFlown: 0,
  oreMined: 0,
  podsSaved: 0,
  anomaliesScanned: 0,
};

function shipDef() { return SHIPS.find((s) => s.id === career.shipId); }

// Effective ship stats after owned refits.
function shipStats() {
  const base = shipDef();
  const s = {
    hull: base.hull, fuel: base.fuel, thrust: base.thrust, turn: base.turn,
    cargo: base.cargo, scanner: base.scanner, mineRate: 1, heatRate: 1,
    heatVent: 1, burn: 1, armour: 0, shield: 0, scoop: false,
    oreValue: 1, dockForgive: 1,
  };
  for (const r of REFITS) if (career.ownedRefits.includes(r.id)) r.apply(s);
  return s;
}

function logCareer(text) {
  career.log.unshift(text);
  if (career.log.length > 12) career.log.length = 12;
}

// ---------------------------------------------------------------------------
// Procedural WebAudio: engine hum, scan ping, pickup chime, alarm.
// Created lazily on the first user gesture (browsers require that).
// ---------------------------------------------------------------------------
const AudioSys = {
  ctx: null, muted: false, humOsc: null, humGain: null,
  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext();
      this.humOsc = this.ctx.createOscillator();
      this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 42;
      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 220;
      this.humOsc.connect(filt); filt.connect(this.humGain); this.humGain.connect(this.ctx.destination);
      this.humOsc.start();
    } catch (e) { this.ctx = null; }
  },
  setHum(level) {
    if (!this.ctx || this.muted) return;
    this.humGain.gain.setTargetAtTime(level * 0.05, this.ctx.currentTime, 0.08);
  },
  blip(freq, dur, type, vol) {
    if (!this.ctx || this.muted) return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.12, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (dur || 0.15));
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + (dur || 0.15));
    } catch (e) { /* audio is best-effort */ }
  },
  chime() { this.blip(660, 0.12, 'sine', 0.14); setTimeout(() => this.blip(990, 0.2, 'sine', 0.14), 90); },
  alarm() { this.blip(220, 0.25, 'square', 0.08); },
};

// ---------------------------------------------------------------------------
// Input: keyboard + mouse.
// ---------------------------------------------------------------------------
const keys = {};
const mouse = { x: 0, y: 0, clicked: false, down: false };
let buttons = []; // clickable rects for the current screen: {x,y,w,h,label,fn}

function onKey(e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys[k] = e.type === 'keydown';
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (e.type === 'keydown') {
    AudioSys.ensure();
    if (k === 'p' || k === 'P') togglePause();
    if (k === 'm' || k === 'M') { AudioSys.muted = !AudioSys.muted; }
    if (k === 'e' || k === 'E') scanPulse();
    if (k === 'escape') backToMap();
  }
}
window.addEventListener('keydown', onKey);
window.addEventListener('keyup', onKey);

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
}
const canvas = document.getElementById('game');
canvas.addEventListener('mousemove', (e) => { const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; });
canvas.addEventListener('mousedown', (e) => { const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; mouse.down = true; AudioSys.ensure(); });
canvas.addEventListener('mouseup', (e) => { const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; mouse.down = false; mouse.clicked = true; });
canvas.addEventListener('click', () => { handleClick(); });

// ---------------------------------------------------------------------------
// Game state.
// ---------------------------------------------------------------------------
const W = 960, H = 540;
const WORLD = 3200; // square world, camera follows the ship
const game = {
  screen: 'title',        // title | hangar | map | play | complete | gameover
  paused: false,
  mission: null,          // mission def
  stats: null,            // effective ship stats
  ship: null,             // {x,y,vx,vy,angle,fuel,hull,heat,cargo}
  entities: null,         // generated per mission
  time: 0,                // mission elapsed seconds
  scanProgress: 0,        // current objective scan progress 0..1
  miningTarget: null,
  message: '', messageT: 0,
  flareT: 0,              // solar flare cycle timer
  completeInfo: null,     // {grade, credits, time, fuelLeft, hullLeft}
  overInfo: null,
  hangarTab: 'ships',     // ships | refits
  mapSel: 0,              // selected mission index
  shake: 0,
  docked: false,
  scanPulseT: 0,
  stars: [],              // background starfield (seeded once)
  nebulae: [],
};
(function initBackdrop() {
  const rng = mulberry32(424242);
  for (let i = 0; i < 220; i++) game.stars.push({ x: rng() * W, y: rng() * H, r: 0.4 + rng() * 1.4, tw: rng() * 6.28 });
  const cols = ['#1b2b5e', '#3a1b5e', '#0e3a4a', '#5e1b2b'];
  for (let i = 0; i < 7; i++) game.nebulae.push({ x: rng() * W, y: rng() * H, r: 90 + rng() * 160, c: cols[i % cols.length] });
})();

function showMessage(text, secs) { game.message = text; game.messageT = secs || 3; }

function togglePause() {
  if (game.screen !== 'play') return;
  game.paused = !game.paused;
  showMessage(game.paused ? 'PAUSED — press P to resume' : 'Resumed', 1.5);
}
function backToMap() {
  if (game.screen === 'play' || game.screen === 'complete' || game.screen === 'gameover') {
    game.screen = 'map'; game.paused = false; AudioSys.setHum(0);
  }
}

// ---------------------------------------------------------------------------
// Mission generation — deterministic from the mission seed.
// ---------------------------------------------------------------------------
function genMission(m) {
  const rng = mulberry32(m.seed);
  const st = shipStats();
  const ent = { beacons: [], rocks: [], pods: [], anomalies: [], caches: [], wells: [], flares: [], depots: [], station: null };
  const cx = WORLD / 2, cy = WORLD / 2;
  // Home station near the spawn.
  ent.station = { x: cx - 700, y: cy + 500, r: 46 };
  // Asteroid field: count scales with mission id.
  const rockCount = 26 + m.id * 4;
  for (let i = 0; i < rockCount; i++) {
    const a = rng() * Math.PI * 2, d = 350 + rng() * 1150;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    if (dist(x, y, ent.station.x, ent.station.y) < 220) continue;
    ent.rocks.push({
      x, y, r: 14 + rng() * 30, rot: rng() * 6.28, spin: (rng() - 0.5) * 0.4,
      verts: 7 + Math.floor(rng() * 4), ore: m.type === 'mine' ? (rng() < 0.75) : (rng() < 0.25),
      oreLeft: 8 + Math.floor(rng() * 10), crystal: m.id === 6,
    });
  }
  function place(minDist, tries) {
    for (let t = 0; t < (tries || 40); t++) {
      const a = rng() * Math.PI * 2, d = 320 + rng() * 1050;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      let ok = dist(x, y, ent.station.x, ent.station.y) > 260;
      if (ok) for (const r of ent.rocks) if (dist(x, y, r.x, r.y) < r.r + minDist) { ok = false; break; }
      if (ok) return { x, y };
    }
    return { x: cx + 400, y: cy - 400 };
  }
  if (m.type === 'survey') {
    for (let i = 0; i < m.counts.beacons; i++) {
      const p = place(140); ent.beacons.push({ x: p.x, y: p.y, r: 26, done: false, prog: 0 });
    }
  }
  if (m.type === 'mine') {
    // ore lives in the rocks themselves; mark the richest ones.
    ent.rocks.sort((a, b) => b.oreLeft - a.oreLeft);
  }
  if (m.type === 'rescue') {
    for (let i = 0; i < m.counts.pods; i++) {
      const p = place(160); ent.pods.push({ x: p.x, y: p.y, r: 16, saved: false, vx: (rng() - 0.5) * 8, vy: (rng() - 0.5) * 8 });
    }
  }
  if (m.type === 'scan' || m.type === 'salvage') {
    const n = m.counts.anomalies || m.counts.caches || 0;
    for (let i = 0; i < n; i++) {
      const p = place(150);
      if (m.type === 'scan') ent.anomalies.push({ x: p.x, y: p.y, r: 24, done: false, prog: 0 });
      else ent.caches.push({ x: p.x, y: p.y, r: 22, done: false, prog: 0 });
    }
  }
  // Hazards by mission.
  if (m.id === 4 || m.id === 9) {
    for (let i = 0; i < 5; i++) { const p = place(200); ent.flares.push({ x: p.x, y: p.y, r: 130 + rng() * 80 }); }
  }
  if (m.id === 5 || m.id === 9) ent.wells.push({ x: cx + 250, y: cy - 200, r: 260, pull: 55 });
  if (m.id === 7) ent.nebula = true; // sensor range halved
  // Fuel depots (not on the fuel-starved Long Haul).
  if (m.id !== 8) {
    for (let i = 0; i < 2; i++) { const p = place(180); ent.depots.push({ x: p.x, y: p.y, r: 22, left: 60 }); }
  }
  return ent;
}

function startMission(m) {
  game.mission = m;
  game.stats = shipStats();
  const st = game.stats;
  game.ship = {
    x: WORLD / 2 - 700, y: WORLD / 2 + 620, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: st.fuel, hull: st.hull, heat: 0, cargo: 0, ore: 0,
  };
  game.entities = genMission(m);
  game.time = 0; game.scanProgress = 0; game.miningTarget = null;
  game.paused = false; game.docked = false; game.flareT = 0; game.scanPulseT = 0;
  game.screen = 'play';
  career.missionsFlown += 1;
  showMessage(m.name + ' — ' + m.brief, 5);
  AudioSys.ensure();
}

function objectivesDone() {
  const m = game.mission, e = game.entities;
  if (m.type === 'survey') return e.beacons.every((b) => b.done);
  if (m.type === 'mine') return game.ship.ore >= m.counts.ore;
  if (m.type === 'rescue') return e.pods.every((p) => p.saved);
  if (m.type === 'scan') return e.anomalies.every((a) => a.done);
  if (m.type === 'salvage') return e.caches.every((c) => c.done);
  return false;
}

function gradeMission() {
  const s = game.ship, m = game.mission;
  const timeRatio = game.time / m.par;
  let score = 100;
  if (timeRatio > 1) score -= Math.min(30, (timeRatio - 1) * 60);
  score -= (1 - s.hull / game.stats.hull) * 25;
  score -= (1 - s.fuel / game.stats.fuel) * 10;
  const grade = score >= 92 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : 'C';
  const bonus = grade === 'S' ? 0.5 : grade === 'A' ? 0.3 : grade === 'B' ? 0.15 : 0;
  const credits = Math.round(m.reward * (1 + bonus) + game.ship.ore * 2 * game.stats.oreValue);
  return { grade, credits, score: Math.round(score) };
}

function completeMission() {
  const g = gradeMission();
  career.credits += g.credits;
  const prev = career.completed[game.mission.id];
  if (!prev || 'SABC'.indexOf(g.grade) < 'SABC'.indexOf(prev)) career.completed[game.mission.id] = g.grade;
  logCareer(game.mission.name + ' complete — grade ' + g.grade + ', +' + g.credits + ' cr');
  game.completeInfo = {
    grade: g.grade, credits: g.credits, time: Math.round(game.time),
    fuelLeft: Math.round(game.ship.fuel), hullLeft: Math.round(game.ship.hull),
    score: g.score, ore: game.ship.ore,
  };
  game.screen = 'complete';
  AudioSys.chime();
}

function failMission(reason) {
  game.overInfo = { reason };
  game.screen = 'gameover';
  AudioSys.alarm();
}

// ---------------------------------------------------------------------------
// Scan pulse (E): pings anomalies/beacons within scanner range.
// ---------------------------------------------------------------------------
function scanPulse() {
  if (game.screen !== 'play' || game.paused) return;
  game.scanPulseT = 0.8;
  AudioSys.blip(880, 0.25, 'sine', 0.12);
  const e = game.entities, s = game.ship;
  const range = game.stats.scanner * (game.entities.nebula ? 0.5 : 1);
  let found = 0;
  for (const a of e.anomalies) if (!a.done && dist(s.x, s.y, a.x, a.y) < range) { a.prog = Math.min(1, a.prog + 0.35); found++; }
  for (const b of e.beacons) if (!b.done && dist(s.x, s.y, b.x, b.y) < range) { b.prog = Math.min(1, b.prog + 0.2); found++; }
  if (found) showMessage('Scan pulse: ' + found + ' contact(s) responding', 2);
}

// ---------------------------------------------------------------------------
// Per-frame update (dt in seconds, fixed-step friendly).
// ---------------------------------------------------------------------------
function update(dt) {
  if (game.screen !== 'play' || game.paused) return;
  const s = game.ship, st = game.stats, e = game.entities, m = game.mission;
  game.time += dt;
  game.flareT += dt;
  if (game.messageT > 0) game.messageT -= dt;
  if (game.scanPulseT > 0) game.scanPulseT -= dt;
  if (game.shake > 0) game.shake -= dt * 2;

  // --- Controls ---
  const thrusting = (keys['w'] || keys['arrowup']) && s.fuel > 0;
  if (keys['a'] || keys['arrowleft']) s.angle -= st.turn * dt;
  if (keys['d'] || keys['arrowright']) s.angle += st.turn * dt;
  if (thrusting) {
    s.vx += Math.cos(s.angle) * st.thrust * dt;
    s.vy += Math.sin(s.angle) * st.thrust * dt;
    s.fuel = Math.max(0, s.fuel - 2.2 * st.burn * dt);
    s.heat = Math.min(100, s.heat + 9 * st.heatRate * dt);
    AudioSys.setHum(0.6 + Math.min(1, Math.abs(s.vx) + Math.abs(s.vy)) / 400);
  } else {
    AudioSys.setHum(0.15);
  }
  if (keys['s'] || keys['arrowdown']) { // retro brake
    s.vx *= Math.max(0, 1 - 1.6 * dt); s.vy *= Math.max(0, 1 - 1.6 * dt);
  }
  // Drag + speed cap.
  const spd = Math.hypot(s.vx, s.vy);
  const cap = 260;
  if (spd > cap) { s.vx *= cap / spd; s.vy *= cap / spd; }
  s.vx *= Math.max(0, 1 - 0.12 * dt); s.vy *= Math.max(0, 1 - 0.12 * dt);

  // Gravity wells pull the ship.
  for (const w of e.wells) {
    const d = dist(s.x, s.y, w.x, w.y);
    if (d < w.r && d > 10) {
      const pull = w.pull * (1 - d / w.r) * dt;
      s.vx += ((w.x - s.x) / d) * pull * 10;
      s.vy += ((w.y - s.y) / d) * pull * 10;
    }
    if (d < 60) { damageHull(25 * dt, 'gravity shear'); }
  }

  s.x += s.vx * dt; s.y += s.vy * dt;
  s.x = clamp(s.x, 40, WORLD - 40); s.y = clamp(s.y, 40, WORLD - 40);

  // Heat: vents over time; overheat damages hull.
  s.heat = Math.max(0, s.heat - 6 * st.heatVent * dt);
  if (s.heat >= 100) { damageHull(6 * dt, 'overheat'); if (Math.floor(game.time * 2) !== Math.floor((game.time - dt) * 2)) AudioSys.alarm(); }

  // Solar flares: cyclic — active 4s of every 12s in flare zones.
  const flareOn = (game.flareT % 12) < 4;
  for (const f of e.flares) {
    if (flareOn && dist(s.x, s.y, f.x, f.y) < f.r) {
      s.heat = Math.min(100, s.heat + 22 * dt);
      if (st.scoop && s.fuel < st.fuel) s.fuel = Math.min(st.fuel, s.fuel + 1.5 * dt);
    }
  }

  // Asteroid collisions + mining.
  game.miningTarget = null;
  for (const r of e.rocks) {
    r.rot += r.spin * dt;
    const d = dist(s.x, s.y, r.x, r.y);
    if (d < r.r + 14) {
      // Push out + bounce, hull damage scaled by impact speed.
      const impact = Math.hypot(s.vx, s.vy);
      const nx = (s.x - r.x) / (d || 1), ny = (s.y - r.y) / (d || 1);
      s.x = r.x + nx * (r.r + 15); s.y = r.y + ny * (r.r + 15);
      const vn = s.vx * nx + s.vy * ny;
      if (vn < 0) { s.vx -= 1.6 * vn * nx; s.vy -= 1.6 * vn * ny; }
      if (impact > 40) {
        damageHull((impact - 40) * 0.09 * (1 - st.armour), 'asteroid impact');
        game.shake = 0.4;
      }
    }
    // Mining: hold SPACE near an ore rock.
    if (r.ore && r.oreLeft > 0 && d < r.r + 70 && keys[' ']) {
      game.miningTarget = r;
      const rate = 6 * st.mineRate * dt;
      const take = Math.min(rate, r.oreLeft);
      if (s.cargo + take <= st.cargo) {
        r.oreLeft -= take; s.cargo += take; s.ore += take;
        career.oreMined += take;
        if (Math.floor(s.ore) !== Math.floor(s.ore - take)) AudioSys.blip(1400, 0.05, 'square', 0.05);
      } else if (s.cargo >= st.cargo) {
        showMessage('Cargo hold full — dock to sell ore', 1.5);
      }
    }
  }

  // Beacons: hold within range to lock the scan.
  for (const b of e.beacons) {
    if (b.done) continue;
    if (dist(s.x, s.y, b.x, b.y) < 90) {
      b.prog += dt / 3;
      if (b.prog >= 1) { b.done = true; AudioSys.chime(); showMessage('Beacon surveyed (' + e.beacons.filter((x) => x.done).length + '/' + e.beacons.length + ')', 2.5); }
    } else b.prog = Math.max(0, b.prog - dt / 6);
  }
  // Anomalies / caches: hold within range (scan pulse helps).
  for (const a of e.anomalies) {
    if (a.done) continue;
    if (dist(s.x, s.y, a.x, a.y) < 110) {
      a.prog += dt / 4;
      if (a.prog >= 1) { a.done = true; career.anomaliesScanned++; AudioSys.chime(); showMessage('Anomaly scanned (' + e.anomalies.filter((x) => x.done).length + '/' + e.anomalies.length + ')', 2.5); }
    }
  }
  for (const c of e.caches) {
    if (c.done) continue;
    if (dist(s.x, s.y, c.x, c.y) < 100) {
      c.prog += dt / 3.5;
      if (c.prog >= 1) { c.done = true; AudioSys.chime(); showMessage('Relic cache secured (' + e.caches.filter((x) => x.done).length + '/' + e.caches.length + ')', 2.5); }
    }
  }
  // Rescue pods drift and are collected on touch.
  for (const p of e.pods) {
    if (p.saved) continue;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (dist(s.x, s.y, p.x, p.y) < 30) {
      p.saved = true; career.podsSaved++; AudioSys.chime();
      showMessage('Crew recovered (' + e.pods.filter((x) => x.saved).length + '/' + e.pods.length + ')', 2.5);
    }
  }
  // Fuel depots refuel on contact.
  for (const d of e.depots) {
    if (d.left > 0 && dist(s.x, s.y, d.x, d.y) < 46) {
      const take = Math.min(30 * dt, d.left, st.fuel - s.fuel);
      if (take > 0) { s.fuel += take; d.left -= take; }
    }
  }

  // Docking: all objectives done + slow + close to station = graded landing.
  const stn = e.station;
  const dStn = dist(s.x, s.y, stn.x, stn.y);
  if (objectivesDone() && dStn < stn.r + 26) {
    const dockSpeed = Math.hypot(s.vx, s.vy);
    const limit = 55 * st.dockForgive;
    if (dockSpeed < limit) {
      // Soft dock: grade scales with approach speed.
      if (dockSpeed < 18) showMessage('PERFECT docking — feather touch', 2);
      completeMission();
      return;
    }
    if (Math.floor(game.time * 2) !== Math.floor((game.time - dt) * 2)) {
      showMessage('Too fast to dock! Slow below ' + Math.round(limit) + ' m/s', 1);
    }
  }

  if (s.hull <= 0) { failMission('Hull integrity lost in the ' + m.zone + '. The rescue tug towed what was left home.'); return; }
  if (s.fuel <= 0 && Math.hypot(s.vx, s.vy) < 5 && !objectivesDone()) {
    // Out of fuel and adrift with work unfinished — a slow, honest end.
    if (game.time > 5) failMission('Out of fuel, adrift in the ' + m.zone + ' with the mission unfinished.');
  }
}

function damageHull(amount, cause) {
  const s = game.ship, st = game.stats;
  let dmg = amount;
  if (st.shield > 0) { const blocked = Math.min(st.shield, dmg); dmg -= blocked; }
  s.hull = Math.max(0, s.hull - dmg);
  if (dmg > 0.5 && Math.floor(game.time * 4) !== Math.floor((game.time - 0.016) * 4)) AudioSys.alarm();
}

// ---------------------------------------------------------------------------
// Rendering.
// ---------------------------------------------------------------------------
const ctx = canvas.getContext('2d');

function cam() {
  const s = game.ship;
  if (!s) return { x: 0, y: 0 };
  let x = s.x - W / 2, y = s.y - H / 2;
  x = clamp(x, 0, WORLD - W); y = clamp(y, 0, WORLD - H);
  if (game.shake > 0) { x += (Math.sin(game.time * 47) * 4) * game.shake; y += (Math.cos(game.time * 53) * 4) * game.shake; }
  return { x, y };
}

function drawBackground() {
  ctx.fillStyle = '#04060f';
  ctx.fillRect(0, 0, W, H);
  for (const n of game.nebulae) {
    const g = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
    g.addColorStop(0, n.c + '55'); g.addColorStop(1, n.c + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 6.2832); ctx.fill();
  }
  for (const st of game.stars) {
    const a = 0.4 + 0.6 * Math.abs(Math.sin(game.time * 0.7 + st.tw));
    ctx.fillStyle = 'rgba(220,232,255,' + a.toFixed(2) + ')';
    ctx.fillRect(st.x, st.y, st.r, st.r);
  }
}

function drawBackgroundWorld(c) {
  ctx.fillStyle = '#04060f';
  ctx.fillRect(0, 0, W, H);
  for (const n of game.nebulae) {
    const nx = n.x - c.x * 0.25, ny = n.y - c.y * 0.25;
    const g = ctx.createRadialGradient(nx, ny, 10, nx, ny, n.r);
    g.addColorStop(0, n.c + '44'); g.addColorStop(1, n.c + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(nx, ny, n.r, 0, 6.2832); ctx.fill();
  }
  // Parallax starfield in world space (seeded positions, wrap by world).
  const rng = mulberry32(777);
  for (let i = 0; i < 260; i++) {
    const sx = rng() * WORLD, sy = rng() * WORLD, r = 0.5 + rng() * 1.3;
    const px = sx - c.x, py = sy - c.y;
    if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
    ctx.fillStyle = 'rgba(220,232,255,0.85)';
    ctx.fillRect(px, py, r, r);
  }
}

function button(x, y, w, h, label, fn, opts) {
  opts = opts || {};
  const hov = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = hov ? (opts.accent || '#274b8f') : (opts.bg || '#12203f');
  ctx.strokeStyle = hov ? '#7fd4ff' : '#2c4a7d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 6); else ctx.rect(x, y, w, h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = opts.fg || '#dfe8ff';
  ctx.font = (opts.font || 'bold 15px "Segoe UI", Arial, sans-serif');
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  buttons.push({ x, y, w, h, fn });
}

function handleClick() {
  if (!mouse.clicked) return;
  mouse.clicked = false;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) {
      AudioSys.ensure();
      b.fn();
      return;
    }
  }
}

function panel(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8,14,32,0.92)';
  ctx.strokeStyle = '#2c4a7d'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h);
  ctx.fill(); ctx.stroke();
  if (title) {
    ctx.fillStyle = '#7fd4ff'; ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(title, x + 16, y + 26);
  }
}

function bar(x, y, w, h, frac, color, label, valueText) {
  ctx.fillStyle = '#0a1226'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.strokeStyle = '#2c4a7d'; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#dfe8ff'; ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label + '  ' + valueText, x + 6, y + h / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
}

function drawTitle() {
  drawBackground();
  // Big planet on the right.
  const pg = ctx.createRadialGradient(760, 150, 20, 760, 150, 150);
  pg.addColorStop(0, '#3d6fb5'); pg.addColorStop(0.6, '#1c3a6e'); pg.addColorStop(1, '#0a1230');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(760, 150, 150, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = 'rgba(127,212,255,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(760, 150, 190, 34, -0.35, 0, 6.2832); ctx.stroke();
  // Little survey ship flying across.
  const sx = 180 + ((game.time * 40) % 700);
  drawShipShape(sx, 330 + Math.sin(game.time * 1.2) * 14, -0.1 + Math.sin(game.time) * 0.08, '#7fd4ff', 1);

  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7fd4ff'; ctx.font = 'bold 54px "Segoe UI", Arial, sans-serif';
  ctx.fillText('STARFALL', 60, 150);
  ctx.fillStyle = '#dfe8ff';
  ctx.fillText('SURVEY', 60, 208);
  ctx.fillStyle = '#9db4e8'; ctx.font = '17px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Pilot a survey ship across the Kestrel Reach.', 62, 244);
  ctx.fillText('Nine missions. Three ships. Eighteen refits. One cluster', 62, 268);
  ctx.fillText('that does not forgive sloppy flying.', 62, 292);

  const done = Object.keys(career.completed).length;
  ctx.fillStyle = '#6b7ca8'; ctx.font = '14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Career: ' + done + '/9 missions complete  ·  ' + career.credits + ' credits  ·  ' +
    career.podsSaved + ' crew rescued  ·  ' + Math.round(career.oreMined) + ' ore mined', 62, 330);

  button(60, 360, 240, 48, '▶  FLY A MISSION', () => { game.screen = 'map'; }, { accent: '#1d5c2e', bg: '#123f22' });
  button(320, 360, 200, 48, 'HANGAR', () => { game.screen = 'hangar'; });
  button(60, 424, 240, 34, 'How to fly', () => { game.screen = 'help'; });
  ctx.fillStyle = '#6b7ca8'; ctx.font = '12px "Segoe UI", Arial, sans-serif';
  ctx.fillText('WASD fly · SPACE mining laser · E scan pulse · P pause · dock slow at the station ring', 62, 492);
}

function drawHelp() {
  drawBackground();
  panel(120, 60, 720, 420, 'HOW TO FLY');
  const lines = [
    'W / ↑ — main thruster (burns fuel, builds heat)',
    'A / D — rotate the ship      S / ↓ — retro brake',
    'SPACE — mining laser (hold near an ore rock)',
    'E — scan pulse (pings anomalies and beacons)',
    'Mouse — all menus and buttons',
    'P — pause      M — mute      Esc — back to the star map',
    '',
    'Every mission ends the same way: finish ALL objectives,',
    'then dock at the home station SLOWLY (under the speed limit',
    'shown on the HUD). Fast dockings bounce off; gentle ones',
    'grade S. Watch fuel, hull and heat — all three can end a run.',
    'Earn credits, buy ships and refits in the Hangar.',
  ];
  ctx.fillStyle = '#dfe8ff'; ctx.font = '15px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, 150, 120 + i * 26));
  button(390, 500 - 40, 180, 40, '←  BACK', () => { game.screen = 'title'; });
}

function drawHangar() {
  drawBackground();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7fd4ff'; ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
  ctx.fillText('HANGAR — ' + shipDef().name, 40, 46);
  ctx.fillStyle = '#ffc46b'; ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
  ctx.fillText(career.credits + ' credits', 780, 46);
  button(40, 60, 130, 32, 'SHIPS', () => { game.hangarTab = 'ships'; }, { bg: game.hangarTab === 'ships' ? '#274b8f' : undefined });
  button(180, 60, 130, 32, 'REFITS (' + career.ownedRefits.length + '/18)', () => { game.hangarTab = 'refits'; }, { bg: game.hangarTab === 'refits' ? '#274b8f' : undefined });
  button(820, 60, 100, 32, '← MAP', () => { game.screen = 'map'; });

  if (game.hangarTab === 'ships') {
    SHIPS.forEach((sh, i) => {
      const y = 110 + i * 118;
      const owned = career.ownedShips.includes(sh.id);
      const active = career.shipId === sh.id;
      panel(40, y, 880, 104, '');
      ctx.fillStyle = sh.color;
      drawShipShape(100, y + 52, -Math.PI / 2, sh.color, 1.4);
      ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(sh.name + '  —  ' + sh.role, 150, y + 30);
      ctx.fillStyle = '#9db4e8'; ctx.font = '13px "Segoe UI", Arial, sans-serif';
      ctx.fillText(sh.desc, 150, y + 54);
      ctx.fillStyle = '#6b7ca8';
      ctx.fillText('Hull ' + sh.hull + ' · Fuel ' + sh.fuel + ' · Thrust ' + sh.thrust + ' · Scanner ' + sh.scanner + ' · Cargo ' + sh.cargo, 150, y + 78);
      if (active) button(760, y + 32, 130, 40, '✓ ACTIVE', () => {}, { bg: '#123f22' });
      else if (owned) button(760, y + 32, 130, 40, 'SELECT', () => { career.shipId = sh.id; logCareer('Switched to ' + sh.name); });
      else button(760, y + 32, 130, 40, 'BUY ' + sh.cost + ' cr', () => {
        if (career.credits >= sh.cost) { career.credits -= sh.cost; career.ownedShips.push(sh.id); career.shipId = sh.id; AudioSys.chime(); logCareer('Bought ' + sh.name); }
        else showMessage('Not enough credits', 2);
      });
    });
  } else {
    // Refits grid, 3 columns x 6 rows.
    REFITS.forEach((r, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = 40 + col * 300, y = 110 + row * 66;
      const owned = career.ownedRefits.includes(r.id);
      ctx.fillStyle = owned ? 'rgba(18,63,34,0.9)' : 'rgba(8,14,32,0.92)';
      ctx.strokeStyle = owned ? '#3f9e5f' : '#2c4a7d';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, 288, 56, 6); else ctx.rect(x, y, 288, 56);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.name, x + 10, y + 20);
      ctx.fillStyle = '#9db4e8'; ctx.font = '11px "Segoe UI", Arial, sans-serif';
      ctx.fillText(r.desc, x + 10, y + 38);
      if (owned) { ctx.fillStyle = '#7fd4a8'; ctx.fillText('OWNED', x + 232, y + 20); }
      else button(x + 216, y + 8, 64, 40, r.cost + ' cr', () => {
        if (career.credits >= r.cost) { career.credits -= r.cost; career.ownedRefits.push(r.id); AudioSys.chime(); logCareer('Installed ' + r.name); }
        else showMessage('Not enough credits', 2);
      });
    });
  }
}

function drawMap() {
  drawBackground();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7fd4ff'; ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
  ctx.fillText('KESTREL REACH — STAR MAP', 40, 46);
  ctx.fillStyle = '#ffc46b'; ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
  ctx.fillText(career.credits + ' credits  ·  ' + shipDef().name, 600, 46);
  button(820, 60, 100, 32, 'HANGAR', () => { game.screen = 'hangar'; });

  MISSIONS.forEach((m, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 40 + col * 300, y = 100 + row * 122;
    const grade = career.completed[m.id];
    const sel = game.mapSel === i;
    ctx.fillStyle = sel ? 'rgba(39,75,143,0.92)' : 'rgba(8,14,32,0.92)';
    ctx.strokeStyle = sel ? '#7fd4ff' : '#2c4a7d'; ctx.lineWidth = sel ? 2.5 : 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, 288, 110, 8); else ctx.rect(x, y, 288, 110);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText((i + 1) + '. ' + m.name, x + 12, y + 28);
    ctx.fillStyle = '#9db4e8'; ctx.font = '12px "Segoe UI", Arial, sans-serif';
    ctx.fillText(m.zone + '  ·  ' + m.type.toUpperCase(), x + 12, y + 50);
    ctx.fillText('Reward ' + m.reward + ' cr  ·  Par ' + m.par + 's', x + 12, y + 70);
    ctx.fillStyle = '#6b7ca8'; ctx.font = '11px "Segoe UI", Arial, sans-serif';
    ctx.fillText(m.hazards, x + 12, y + 90);
    if (grade) {
      ctx.fillStyle = grade === 'S' ? '#ffd76b' : '#7fd4a8';
      ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
      ctx.fillText(grade, x + 252, y + 34);
    }
    buttons.push({ x, y, w: 288, h: 110, fn: () => { game.mapSel = i; startMission(m); } });
  });

  // Career log at the bottom.
  ctx.fillStyle = '#6b7ca8'; ctx.font = '13px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  const logLine = career.log.length ? career.log[0] : 'No flights logged yet — the Reach is waiting, pilot.';
  ctx.fillText('LOG: ' + logLine, 40, 500);
  ctx.fillText('Click a mission to launch.  ' + Object.keys(career.completed).length + '/9 complete.', 40, 522);
}

function drawShipShape(x, y, angle, color, scale) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale || 1, scale || 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0a1230';
  ctx.beginPath(); ctx.arc(4, 0, 3.4, 0, 6.2832); ctx.fill();
  ctx.restore();
}

function drawPlay() {
  const s = game.ship, e = game.entities, m = game.mission;
  const c = cam();
  drawBackgroundWorld(c);
  const flareOn = (game.flareT % 12) < 4;

  ctx.save();
  ctx.translate(-c.x, -c.y);

  // World border.
  ctx.strokeStyle = 'rgba(127,212,255,0.25)'; ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, WORLD - 40, WORLD - 40);

  // Gravity wells.
  for (const w of e.wells) {
    const g = ctx.createRadialGradient(w.x, w.y, 10, w.x, w.y, w.r);
    g.addColorStop(0, 'rgba(180,80,255,0.5)'); g.addColorStop(1, 'rgba(180,80,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#d9a5ff'; ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GRAVITY WELL', w.x, w.y - w.r - 8);
  }
  // Flare zones.
  for (const f of e.flares) {
    ctx.fillStyle = flareOn ? 'rgba(255,120,40,0.28)' : 'rgba(255,120,40,0.08)';
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = flareOn ? '#ff7830' : 'rgba(255,120,40,0.4)';
    ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = flareOn ? '#ffb37a' : '#c98a5a'; ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(flareOn ? '⚠ SOLAR FLARE ACTIVE' : 'flare zone', f.x, f.y);
  }
  // Station (home) + dock ring.
  const stn = e.station;
  ctx.strokeStyle = objectivesDone() ? '#7fd4a8' : '#7fd4ff'; ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.arc(stn.x, stn.y, stn.r + 26, 0, 6.2832); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#274b8f';
  ctx.beginPath(); ctx.arc(stn.x, stn.y, stn.r, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#7fd4ff';
  ctx.beginPath(); ctx.arc(stn.x, stn.y, stn.r - 12, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#0a1230'; ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOME', stn.x, stn.y - 2); ctx.fillText('STATION', stn.x, stn.y + 11);
  if (objectivesDone()) {
    ctx.fillStyle = '#7fd4a8'; ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
    ctx.fillText('DOCK HERE — slow under ' + Math.round(55 * game.stats.dockForgive) + ' m/s', stn.x, stn.y - stn.r - 36);
  }
  // Fuel depots.
  for (const d of e.depots) {
    if (d.left <= 0) continue;
    ctx.fillStyle = '#3f9e5f';
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.fillText('FUEL', d.x, d.y + 4);
  }
  // Beacons.
  for (const b of e.beacons) {
    ctx.strokeStyle = b.done ? '#7fd4a8' : '#ffd76b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.2832); ctx.stroke();
    if (!b.done && b.prog > 0) {
      ctx.fillStyle = 'rgba(255,215,107,0.35)';
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + b.prog * 6.2832); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = b.done ? '#7fd4a8' : '#ffd76b'; ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText(b.done ? '✓ SURVEYED' : 'BEACON', b.x, b.y - b.r - 6);
  }
  // Anomalies.
  for (const a of e.anomalies) {
    const pulse = 1 + 0.12 * Math.sin(game.time * 4);
    ctx.strokeStyle = a.done ? '#7fd4a8' : '#c99aff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(a.x, a.y, a.r * pulse, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = '#c99aff'; ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText('?', a.x, a.y + 5);
    ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText(a.done ? '✓ SCANNED' : 'ANOMALY', a.x, a.y - a.r - 6);
  }
  // Relic caches.
  for (const cc of e.caches) {
    ctx.fillStyle = cc.done ? '#7fd4a8' : '#ffd76b';
    ctx.fillRect(cc.x - 11, cc.y - 11, 22, 22);
    ctx.fillStyle = '#0a1230'; ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.fillText('◈', cc.x, cc.y + 4);
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText(cc.done ? '✓ SALVAGED' : 'RELIC', cc.x, cc.y - 18);
  }
  // Rescue pods.
  for (const p of e.pods) {
    if (p.saved) continue;
    ctx.fillStyle = '#ff8fb0';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText('SOS', p.x, p.y + 4);
  }
  // Asteroids (seeded polygon shapes).
  for (const r of e.rocks) {
    ctx.save();
    ctx.translate(r.x, r.y); ctx.rotate(r.rot);
    ctx.fillStyle = r.crystal ? '#8fd4e8' : (r.ore ? '#6b5a3a' : '#3a4358');
    ctx.strokeStyle = r.crystal ? '#c9f2ff' : '#556080'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < r.verts; i++) {
      const a = (i / r.verts) * 6.2832;
      const rr = r.r * (0.78 + 0.22 * Math.abs(Math.sin(i * 2.7 + r.r)));
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (r.ore && r.oreLeft > 0) {
      ctx.fillStyle = r.crystal ? '#e8fbff' : '#ffd76b';
      ctx.beginPath(); ctx.arc(-r.r * 0.3, -r.r * 0.2, 4, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(r.r * 0.35, r.r * 0.3, 3, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  // Mining laser beam.
  if (game.miningTarget) {
    const t = game.miningTarget;
    ctx.strokeStyle = '#ff5a5a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); ctx.stroke();
  }
  // Scan pulse ring.
  if (game.scanPulseT > 0) {
    const rr = (0.8 - game.scanPulseT) / 0.8 * game.stats.scanner;
    ctx.strokeStyle = 'rgba(127,212,255,' + (game.scanPulseT / 0.8).toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, 6.2832); ctx.stroke();
  }
  // Ship + thruster flame.
  const thrusting = (keys['w'] || keys['arrowup']) && s.fuel > 0;
  if (thrusting) {
    const fx = s.x - Math.cos(s.angle) * 12, fy = s.y - Math.sin(s.angle) * 12;
    ctx.fillStyle = '#ff9a3d';
    ctx.beginPath();
    ctx.moveTo(fx - Math.cos(s.angle) * (14 + 8 * Math.abs(Math.sin(game.time * 30))), fy - Math.sin(s.angle) * (14 + 8 * Math.abs(Math.sin(game.time * 30))));
    ctx.lineTo(fx + Math.cos(s.angle + 2.4) * 7, fy + Math.sin(s.angle + 2.4) * 7);
    ctx.lineTo(fx + Math.cos(s.angle - 2.4) * 7, fy + Math.sin(s.angle - 2.4) * 7);
    ctx.closePath(); ctx.fill();
  }
  drawShipShape(s.x, s.y, s.angle, shipDef().color, 1);
  ctx.restore();

  drawHUD();
  if (game.paused) {
    ctx.fillStyle = 'rgba(4,6,15,0.65)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.font = '16px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Press P to resume · Esc to abandon to the star map', W / 2, H / 2 + 24);
  }
  if (game.messageT > 0) {
    ctx.fillStyle = 'rgba(8,14,32,0.9)';
    ctx.fillRect(120, H - 44, W - 240, 30);
    ctx.strokeStyle = '#2c4a7d'; ctx.strokeRect(120, H - 44, W - 240, 30);
    ctx.fillStyle = '#dfe8ff'; ctx.font = '13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(game.message, W / 2, H - 29);
    ctx.textBaseline = 'alphabetic';
  }
}

function objectiveText() {
  const m = game.mission, e = game.entities, s = game.ship;
  if (m.type === 'survey') return 'Survey beacons: ' + e.beacons.filter((b) => b.done).length + '/' + e.beacons.length;
  if (m.type === 'mine') return 'Ore mined: ' + Math.floor(s.ore) + '/' + m.counts.ore + '  (cargo ' + Math.floor(s.cargo) + '/' + game.stats.cargo + ')';
  if (m.type === 'rescue') return 'Crew rescued: ' + e.pods.filter((p) => p.saved).length + '/' + e.pods.length;
  if (m.type === 'scan') return 'Anomalies scanned: ' + e.anomalies.filter((a) => a.done).length + '/' + e.anomalies.length;
  if (m.type === 'salvage') return 'Relics salvaged: ' + e.caches.filter((c) => c.done).length + '/' + e.caches.length;
  return '';
}

function drawHUD() {
  const s = game.ship, st = game.stats, m = game.mission;
  ctx.fillStyle = 'rgba(8,14,32,0.85)';
  ctx.fillRect(0, 0, W, 58);
  ctx.strokeStyle = '#2c4a7d'; ctx.beginPath(); ctx.moveTo(0, 58); ctx.lineTo(W, 58); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7fd4ff'; ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText(m.id + '. ' + m.name + ' — ' + m.zone, 12, 22);
  ctx.fillStyle = '#dfe8ff'; ctx.font = '13px "Segoe UI", Arial, sans-serif';
  ctx.fillText(objectiveText(), 12, 44);
  ctx.fillStyle = '#9db4e8'; ctx.font = '12px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Time ' + Math.floor(game.time) + 's / par ' + m.par + 's', W - 12, 22);
  ctx.fillText(objectivesDone() ? '✓ ALL OBJECTIVES DONE — DOCK AT HOME STATION' : 'Dock at the station ring when done', W - 12, 44);
  ctx.textAlign = 'left';
  bar(12, 66, 150, 16, s.fuel / st.fuel, '#3f9e5f', 'FUEL', Math.round(s.fuel) + '/' + st.fuel);
  bar(172, 66, 150, 16, s.hull / st.hull, s.hull / st.hull < 0.3 ? '#e84a4a' : '#7fd4ff', 'HULL', Math.round(s.hull) + '/' + st.hull);
  bar(332, 66, 150, 16, 1 - s.heat / 100, s.heat > 75 ? '#ff7830' : '#c99aff', 'HEAT', Math.round(s.heat) + '°');
  const spd = Math.round(Math.hypot(s.vx, s.vy));
  ctx.fillStyle = '#9db4e8'; ctx.font = '12px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Speed ' + spd + ' m/s   ·   Credits ' + career.credits + '   ·   ' + shipDef().name, 500, 78);
  drawMinimap();
}

function drawMinimap() {
  const s = game.ship, e = game.entities;
  const mw = 130, mh = 130, mx = W - mw - 12, my = H - mh - 12;
  const k = mw / WORLD;
  ctx.fillStyle = 'rgba(8,14,32,0.85)';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = '#2c4a7d'; ctx.strokeRect(mx, my, mw, mh);
  function dot(x, y, color, r) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(mx + x * k, my + y * k, r || 2, 0, 6.2832); ctx.fill();
  }
  dot(e.station.x, e.station.y, '#7fd4ff', 3);
  for (const b of e.beacons) if (!b.done) dot(b.x, b.y, '#ffd76b');
  for (const a of e.anomalies) if (!a.done) dot(a.x, a.y, '#c99aff');
  for (const cc of e.caches) if (!cc.done) dot(cc.x, cc.y, '#ffd76b');
  for (const p of e.pods) if (!p.saved) dot(p.x, p.y, '#ff8fb0');
  for (const d of e.depots) if (d.left > 0) dot(d.x, d.y, '#3f9e5f');
  dot(s.x, s.y, '#ffffff', 3);
  ctx.fillStyle = '#9db4e8'; ctx.font = '10px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MAP', mx + 4, my + 11);
}

function drawComplete() {
  drawBackground();
  const info = game.completeInfo;
  panel(230, 90, 500, 360, 'MISSION COMPLETE — ' + game.mission.name);
  const gradeColor = info.grade === 'S' ? '#ffd76b' : info.grade === 'A' ? '#7fd4a8' : '#dfe8ff';
  ctx.fillStyle = gradeColor; ctx.font = 'bold 72px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GRADE ' + info.grade, W / 2, 220);
  ctx.fillStyle = '#dfe8ff'; ctx.font = '17px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Score ' + info.score + '  ·  Time ' + info.time + 's (par ' + game.mission.par + 's)', W / 2, 262);
  ctx.fillText('Fuel left ' + info.fuelLeft + '  ·  Hull left ' + info.hullLeft + '  ·  Ore banked ' + Math.floor(info.ore), W / 2, 292);
  ctx.fillStyle = '#ffc46b'; ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText('+' + info.credits + ' credits  →  balance ' + career.credits, W / 2, 330);
  ctx.fillStyle = '#9db4e8'; ctx.font = '14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Best grade for this mission: ' + (career.completed[game.mission.id] || info.grade), W / 2, 366);
  button(300, 396, 170, 42, '★ STAR MAP', () => { game.screen = 'map'; });
  button(490, 396, 170, 42, 'HANGAR', () => { game.screen = 'hangar'; });
}

function drawGameOver() {
  drawBackground();
  panel(230, 110, 500, 300, 'MISSION FAILED');
  ctx.fillStyle = '#ff8f8f'; ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SHIP LOST', W / 2, 200);
  ctx.fillStyle = '#dfe8ff'; ctx.font = '15px "Segoe UI", Arial, sans-serif';
  const words = (game.overInfo.reason || '').match(/.{1,52}(\s|$)/g) || [];
  words.forEach((w, i) => ctx.fillText(w.trim(), W / 2, 240 + i * 24));
  ctx.fillStyle = '#9db4e8'; ctx.font = '14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('The Reach keeps what it takes. Refit, refuel, and fly again.', W / 2, 240 + words.length * 24 + 16);
  button(300, 340, 170, 42, '★ STAR MAP', () => { game.screen = 'map'; });
  button(490, 340, 170, 42, '↻ RETRY', () => { startMission(game.mission); });
}

// ---------------------------------------------------------------------------
// Main loop.
// ---------------------------------------------------------------------------
let lastT = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  game.time += 0; // title screens animate with their own clock below
  buttons = [];
  if (game.screen === 'play') update(dt);
  // Menu screens still animate (star twinkle, flying ship).
  if (game.screen !== 'play') game.time += dt;
  switch (game.screen) {
    case 'title': drawTitle(); break;
    case 'help': drawHelp(); break;
    case 'hangar': drawHangar(); break;
    case 'map': drawMap(); break;
    case 'play': drawPlay(); break;
    case 'complete': drawComplete(); break;
    case 'gameover': drawGameOver(); break;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug / test hook (used by the automated screenshot + playability checks;
// harmless in normal play — it only exposes the same state the UI shows).
window.__STARFALL__ = {
  game, career, SHIPS, REFITS, MISSIONS,
  startMission, completeMission, failMission,
  setScreen(s) { game.screen = s; },
};
