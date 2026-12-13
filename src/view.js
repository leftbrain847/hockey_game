// The 3D side: toy-soldier figures (proportions from football_game's stand-in body, one solid colour per side) on a
// light background. Reads the game state, never changes it.
import * as THREE from 'three';
import { CONFIG } from './rules.js';

export const LOOK = { bg: '#eef0f2', ice: '#f7fbff', sides: ['#2f6fde', '#d8432f'], finish: { roughness: 0.65, metalness: 0.05 }, visibleL: 25, minW: 27, pitch: 1.25, vfov: 38, scale: 1.5 };
const B = { hipY: 0.96, thigh: 0.44, shin: 0.45, torso: 0.52, shoulderX: 0.25, hipX: 0.11, head: 0.135 };
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8).translate(0, -l / 2 - r * 0.5, 0);
let G;
const geo = () => (G ||= {
  thigh: cap(0.085, B.thigh - 0.12), shin: cap(0.062, B.shin - 0.1), skate: new THREE.BoxGeometry(0.1, 0.07, 0.3).translate(0, -0.03, 0.06),
  pelvis: new THREE.CapsuleGeometry(0.13, 0.16, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.85),
  torso: new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).translate(0, 0.3, 0).scale(1.2, 1, 0.78),
  head: new THREE.SphereGeometry(B.head, 14, 10).scale(1, 1.02, 1.12), arm: cap(0.055, 0.2), stick: new THREE.BoxGeometry(0.035, 0.03, 1.5),
  pad: new THREE.BoxGeometry(0.2, 0.7, 0.14),
});

function figure(hex, goalie) {
  const g = geo(), mat = new THREE.MeshStandardMaterial({ color: hex, ...LOOK.finish });
  const root = new THREE.Group(), body = new THREE.Group(), add = (geom, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); parent.add(m); return m; };
  body.position.y = B.hipY; root.add(body);
  add(g.pelvis, body); add(g.torso, body); add(g.head, body, 0, B.torso + 0.26, 0.02);
  const legs = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.set(s * B.hipX, 0, 0); body.add(l); add(g.thigh, l); const sh = new THREE.Group(); sh.position.y = -B.thigh; l.add(sh); add(g.shin, sh); add(g.skate, sh, 0, -B.shin, 0); return l; });
  const arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(s * B.shoulderX, B.torso, 0); a.rotation.x = -0.9; body.add(a); add(g.arm, a); return a; });
  const stick = add(g.stick, body, 0.3, -0.45, 0.65); stick.rotation.x = 0.35;
  if (goalie) { add(g.pad, body, -0.14, -0.55, 0.1); add(g.pad, body, 0.14, -0.55, 0.1); root.scale.setScalar(1.12 * LOOK.scale); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1b1f24' }));
  ring.position.y = 0.02; ring.visible = false; root.add(ring);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.16 }));
  shadow.position.y = 0.015; root.add(shadow);
  if (!goalie) root.scale.setScalar(LOOK.scale);
  return { root, body, legs, arms, ring, phase: 0 };
}

function iceTexture() {
  const R = CONFIG.rink, k = 20, c = document.createElement('canvas');
  c.width = R.hx * 2 * k; c.height = R.hz * 2 * k;
  const x = c.getContext('2d'), X = (v) => (v + R.hx) * k, Z = (v) => (v + R.hz) * k;
  x.fillStyle = LOOK.ice; x.fillRect(0, 0, c.width, c.height);
  const line = (px, col, w) => { x.fillStyle = col; x.fillRect(X(px) - w / 2, 0, w, c.height); };
  line(0, '#d8432f', 8); line(-10, '#2f6fde', 8); line(10, '#2f6fde', 8); line(-R.goalX, '#d8432f', 3); line(R.goalX, '#d8432f', 3);
  x.strokeStyle = '#2f6fde'; x.lineWidth = 3; x.beginPath(); x.arc(X(0), Z(0), 4.5 * k, 0, 7); x.stroke();
  x.fillStyle = '#2f6fde'; x.beginPath(); x.arc(X(0), Z(0), 0.4 * k, 0, 7); x.fill();
  for (const sx of [-1, 1]) { x.fillStyle = 'rgba(120,170,230,.35)'; x.beginPath(); x.arc(X(sx * R.goalX), Z(0), 3 * k, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? -Math.PI / 2 : Math.PI / 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createView(canvas) {
  const R = CONFIG.rink, r = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(LOOK.bg);
  const cam = new THREE.PerspectiveCamera(LOOK.vfov, 2, 0.5, 200);
  scene.add(new THREE.HemisphereLight('#ffffff', '#c9d1d9', 1.5));
  const sun = new THREE.DirectionalLight('#ffffff', 1.8); sun.position.set(-10, 30, 14); scene.add(sun);
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(R.hx * 2, R.hz * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: iceTexture(), roughness: 0.35 }));
  scene.add(ice);
  const wall = new THREE.MeshStandardMaterial({ color: '#c9d0d8', roughness: 0.8 });
  for (const [w, d, x, z] of [[R.hx * 2 + 1, 0.5, 0, R.hz + 0.25], [R.hx * 2 + 1, 0.5, 0, -R.hz - 0.25], [0.5, R.hz * 2, R.hx + 0.25, 0], [0.5, R.hz * 2, -R.hx - 0.25, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, d), wall); m.position.set(x, 0.55, z); scene.add(m);
  }
  const net = new THREE.MeshStandardMaterial({ color: '#d8432f', transparent: true, opacity: 0.45 });
  for (const s of [-1, 1]) {
    const n = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, R.goalHalf * 2 + 0.2), net); n.position.set(s * (R.goalX + 0.8), 0.55, 0); scene.add(n);
    for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), new THREE.MeshStandardMaterial({ color: '#d8432f' })); p.position.set(s * R.goalX, 0.6, z * R.goalHalf); scene.add(p); }
  }
  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14), new THREE.MeshStandardMaterial({ color: '#15181c' })); puck.position.y = 0.06; scene.add(puck);
  const figs = [0, 1].map((t) => [0, 1, 2, 3, 4, 5].map((i) => { const f = figure(LOOK.sides[t], i === 0); scene.add(f.root); return f; }));
  let dist = 30, fx = 0, fz = 0, visZ = 14;
  cam.up.set(1, 0, 0); // the rink's length runs up the screen; team 0 attacks up
  const resize = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    const hf = 2 * Math.atan(Math.tan((LOOK.vfov * Math.PI) / 360) * cam.aspect);
    dist = Math.max(LOOK.visibleL / 2 / Math.tan((LOOK.vfov * Math.PI) / 360), LOOK.minW / 2 / Math.tan(hf / 2));
    visZ = dist * Math.tan(hf / 2);
  };
  resize(); addEventListener('resize', resize);
  const SKIN = 1;
  function draw(g, dt) {
    for (let t = 0; t < 2; t++) for (let i = 0; i < 6; i++) {
      const s = g.teams[t][i], f = figs[t][i], v = Math.hypot(s.vx, s.vz);
      f.root.position.set(s.x, 0, s.z); f.root.rotation.y = Math.atan2(s.fx, s.fz);
      f.phase += v * dt * 1.1; const sw = Math.sin(f.phase) * Math.min(1, v / 5) * 0.7;
      f.legs[0].rotation.x = sw; f.legs[1].rotation.x = -sw; f.body.rotation.x = Math.min(0.3, v * 0.04);
      f.ring.visible = t === 0 && i === g.ctl; f.ring.scale.setScalar(SKIN);
    }
    puck.position.x = g.puck.x; puck.position.z = g.puck.z;
    const lim = R.hx - LOOK.visibleL / 2, zl = Math.max(0, R.hz - visZ);
    fx += (Math.max(-lim, Math.min(lim, g.puck.x + g.puck.vx * 0.15)) - fx) * 0.1;
    fz += (Math.max(-zl, Math.min(zl, g.puck.z)) - fz) * 0.1;
    cam.position.set(fx - Math.cos(LOOK.pitch) * dist, Math.sin(LOOK.pitch) * dist, fz); cam.lookAt(fx, 0, fz);
    r.render(scene, cam);
  }
  return { draw, resize };
}
