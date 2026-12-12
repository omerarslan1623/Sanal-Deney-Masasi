// Sanal Deney Masası: 3D görünüm
// Breadboard'daki devreyi three.js ile 3 boyutlu çizer. Devre değiştikçe kendini yeniler.
// Dünya koordinatları breadboard SVG'siyle aynıdır: x sağa, z aşağıya (izleyiciye doğru), y yukarı.
import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { solveWires, solveCables, WIRE_R, COLLAR_TOP } from './wirephys.js';

let V = null;

export function open(B) {
  if (!V) V = init(B);
  V.show();
}

function init(B) {
  const host = document.getElementById('v3d');
  const cv = host.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0d2436');
  scene.fog = new THREE.Fog('#0d2436', 2500, 7000);

  const cam = new THREE.PerspectiveCamera(40, 1, 2, 9000);
  const ctl = new OrbitControls(cam, cv);
  ctl.enableDamping = true;
  ctl.dampingFactor = 0.08;
  ctl.maxPolarAngle = Math.PI * 0.48;
  ctl.minDistance = 60;
  ctl.maxDistance = 4000;
  ctl.screenSpacePanning = true;
  ctl.autoRotateSpeed = 1.2;

  scene.add(new THREE.HemisphereLight('#e8f3ff', '#123047', 1.6));
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // masa örtüsü
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshStandardMaterial({ color: '#1a4562', roughness: 0.95 })
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -16;
  table.receiveShadow = true;
  scene.add(table);

  const boardG = new THREE.Group();
  const partsG = new THREE.Group();
  scene.add(boardG, partsG);

  const st = { cols: -1, sig: '', dirty: true, last: 0, open: false, raf: 0, smoke: [], danger: [], tween: null, wires: [], obs: [], wireKey: '', wirePts: null };

  // ---------- yardımcılar ----------
  const mats = new Map();
  function mat(color, o = {}) {
    const k = color + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o }));
    return mats.get(k);
  }
  const METAL = mat('#c3c8ce', { metalness: 0.85, roughness: 0.3 });
  const texCache = new Map();

  const P = (r, c, y = 0) => new THREE.Vector3(B.hx(c), y, B.hy(r));

  function mesh(geo, m, shadow = true) {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    return o;
  }
  function tube(pts, radius, m, tension = 0.5) {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', tension);
    return mesh(new THREE.TubeGeometry(curve, Math.max(12, pts.length * 10), radius, 8, false), m);
  }
  // bir silindiri/kapsülü a'dan b'ye uzanacak şekilde döndür
  function alongDir(o, dir) {
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    return o;
  }
  function canvasTex(w, h, draw, key) {
    if (key && texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (key) texCache.set(key, t);
    return t;
  }
  function label(text, bg, fg = '#fff', size = 14) {
    const key = 'lbl|' + text + bg + fg;
    const tex = canvasTex(Math.max(64, text.length * 30 + 28), 64, (g, w, h) => {
      g.fillStyle = bg;
      roundRect(g, 2, 6, w - 4, h - 12, 12); g.fill();
      g.fillStyle = fg;
      g.font = '800 38px Archivo, system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    }, key);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
    const asp = tex.image.width / tex.image.height;
    sp.scale.set(size * asp, size, 1);
    return sp;
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  const glowTex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }, 'glow');
  const smokeTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(150,150,150,.9)'); gr.addColorStop(1, 'rgba(150,150,150,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }, 'smoke');
  function glow(color, pos, size, strength) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, opacity: strength, depthWrite: false }));
    sp.position.copy(pos); sp.scale.set(size, size, 1);
    return sp;
  }
  function addSmoke(pos) {
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      sp.userData = { base: pos.clone(), ph: i / 3 };
      partsG.add(sp); st.smoke.push(sp);
    }
  }
  function addDanger(pos, r) {
    const ring = mesh(new THREE.TorusGeometry(r, 2.2, 8, 40), new THREE.MeshBasicMaterial({ color: '#ff3b1f', transparent: true }), false);
    ring.rotation.x = -Math.PI / 2; ring.position.copy(pos);
    partsG.add(ring); st.danger.push(ring);
  }

  // ---------- breadboard ----------
  function buildBoard() {
    boardG.clear();
    const W = B.BW(), H = 348;
    const side = mat('#dcd7c8', { roughness: 0.8 });
    const body = mesh(new THREE.BoxGeometry(W, 14, H), side);
    body.position.set(W / 2, -7.05, H / 2);
    boardG.add(body);
    const k = 3;
    const tex = canvasTex(Math.round(W * k), H * k, (g) => {
      g.scale(k, k);
      g.fillStyle = '#f5f3ec'; g.fillRect(0, 0, W, H);
      const ra = (y, c) => { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(20, y); g.lineTo(W - 20, y); g.stroke(); };
      ra(8, '#d6403a'); ra(52, '#2f6fd6'); ra(296, '#d6403a'); ra(340, '#2f6fd6');
      g.fillStyle = '#d9d4c5'; g.fillRect(14, 170, W - 28, 8);
      g.textAlign = 'center';
      [[0, '+', '#d6403a'], [1, '−', '#2f6fd6'], [12, '+', '#d6403a'], [13, '−', '#2f6fd6']].forEach(([r, t, c]) => {
        g.fillStyle = c; g.font = '800 12px Archivo, sans-serif';
        g.fillText(t, 9, B.hy(r) + 4); g.fillText(t, W - 9, B.hy(r) + 4);
      });
      g.fillStyle = '#9b968a'; g.font = '10px Archivo, sans-serif';
      'abcdefghij'.split('').forEach((l, i) => g.fillText(l, 13, B.hy(i + 2) + 4));
      g.font = '9px Archivo, sans-serif';
      const cols = B.cols();
      for (let c = 0; c < cols; c++) if (c === 0 || (c + 1) % 5 === 0) g.fillText(String(c + 1), B.hx(c), B.hy(2) - 12);
      for (let r = 0; r < 14; r++) for (let c = 0; c < cols; c++) {
        g.fillStyle = '#d8d4c8'; g.fillRect(B.hx(c) - 4.5, B.hy(r) - 4.5, 9, 9);
        g.fillStyle = '#2c2c2c'; g.fillRect(B.hx(c) - 3.5, B.hy(r) - 3.5, 7, 7);
      }
    }, 'board' + W);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(W / 2, 0.02, H / 2);
    top.receiveShadow = true;
    boardG.add(top);
    // orta kanal oyuğu
    const ch = mesh(new THREE.BoxGeometry(W - 28, 1, 8), mat('#cfc9b8'), false);
    ch.position.set(W / 2, -0.4, 174);
    boardG.add(ch);

    const T = center();
    sun.position.set(T.x - W * 0.35, 900, T.z + 650);
    sun.target.position.copy(T);
    const sc = sun.shadow.camera;
    const ext = Math.max(W, H) * 0.75 + 120;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 10; sc.far = 3000;
    sc.updateProjectionMatrix();
  }
  const center = () => new THREE.Vector3(B.BW() / 2, 0, 174);

  // kabloların içinden geçemeyeceği kutu (yaklaşık)
  function block(cx, cz, hx, hz, y0, y1) { st.obs.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz, y0, y1 }); }
  function blockAlong(M, dir, halfLen, rad, y0, y1) {
    block(M.x, M.z, Math.abs(dir.x) * halfLen + rad, Math.abs(dir.z) * halfLen + rad, y0, y1);
  }

  // ---------- parçalar ----------
  function legs(a, b, h, ia, ib, m = METAL, r = 0.9) {
    // a, b: delik konumları; ia, ib: gövdenin bağlandığı noktalar (h yüksekliğinde)
    partsG.add(tube([a.clone().setY(-3), a.clone().setY(h * 0.55), ia], r, m, 0.2));
    partsG.add(tube([b.clone().setY(-3), b.clone().setY(h * 0.55), ib], r, m, 0.2));
  }

  function twoLead(p, d) {
    const a = P(p.a.r, p.a.c), b = P(p.b.r, p.b.c);
    const v = b.clone().sub(a), dist = v.length() || 1, dir = v.clone().divideScalar(dist);
    const M = a.clone().add(b).multiplyScalar(0.5);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);

    if (p.type === 'wire') {
      // tüpü fizik çözümünden sonra çiziyoruz (drawWires); burada sadece uçlar
      const col = p.col || '#e0452b';
      st.wires.push({ a, b, col, id: p.id });
      const dark = '#' + new THREE.Color(col).multiplyScalar(0.62).getHexString();
      [a, b].forEach((q) => {
        const pin = mesh(new THREE.CylinderGeometry(0.9, 0.9, 7, 8), METAL, false); pin.position.copy(q).setY(-2.3);
        const collar = mesh(new THREE.CylinderGeometry(WIRE_R * 1.08, WIRE_R * 1.32, COLLAR_TOP - 1.2, 16), mat(dark, { roughness: 0.4 }));
        collar.position.copy(q).setY(1.2 + (COLLAR_TOP - 1.2) / 2);
        // uca basılı tutunca sadece bu uç taşınsın
        const end = q === a ? 'a' : 'b';
        pin.userData.end = end; collar.userData.end = end;
        partsG.add(pin, collar);
      });
      return M.setY(Math.min(22, dist * 0.3) + 8);
    }

    if (p.type === 'btn') {
      // kare gövdeli buton: basılıyken başlık içeri girer ve yeşil halka yanar; dokununca basılır/bırakılır
      const H = 5, on = !!p.on;
      legs(a, b, H, M.clone().addScaledVector(dir, -8).setY(H), M.clone().addScaledVector(dir, 8).setY(H));
      const body = mesh(new THREE.BoxGeometry(18, 9, 18), mat('#2b2b2b', { roughness: 0.6 })); body.rotation.y = -Math.atan2(dir.z, dir.x);
      body.position.copy(M).setY(H + 4.5); body.userData.swId = p.id; partsG.add(body);
      const cap = mesh(new THREE.CylinderGeometry(5.6, 5.6, on ? 1.5 : 5, 20), mat(on ? '#8f2a1c' : '#e0452b', { roughness: 0.35 }));
      cap.position.copy(M).setY(H + 9 + (on ? 0.75 : 2.5)); cap.userData.swId = p.id; partsG.add(cap);
      if (on) { const ring = mesh(new THREE.TorusGeometry(6.6, 0.9, 8, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#53e08a' }), false); ring.position.copy(M).setY(H + 9.3); ring.userData.swId = p.id; partsG.add(ring); }
      blockAlong(M, dir, 9, 9, 0, H + 14);
      return M.setY(H + 14);
    }

    if (p.type === 'res') {
      const H = 8, Lb = Math.max(12, Math.min(28, dist - 8));
      const ia = M.clone().addScaledVector(dir, -Lb / 2).setY(H), ib = M.clone().addScaledVector(dir, Lb / 2).setY(H);
      legs(a, b, H, ia, ib);
      const hot = !p.burnt && d.p > B.PMAX;
      const bodyCol = p.burnt ? '#2a1d14' : hot ? '#f0a46a' : '#e7cf9d';
      const body = alongDir(mesh(new THREE.CapsuleGeometry(5.2, Math.max(1, Lb - 10.4), 6, 18), mat(bodyCol, hot ? { emissive: '#ff5a1f', emissiveIntensity: 0.6 } : {})), dir);
      body.position.copy(M).setY(H);
      partsG.add(body);
      blockAlong(M, dir, Lb / 2, 5.2, H - 5.2, H + 5.2);
      if (!p.burnt) {
        const s = Lb / 28;
        [...B.bands(p.value), '#c9a227'].forEach((c, i) => {
          const off = (i < 3 ? -9 + i * 5 : 7) * s + 1.3 * s;
          const band = alongDir(mesh(new THREE.CylinderGeometry(5.45, 5.45, 2.6 * s, 18), mat(c, i === 3 ? { metalness: 0.7, roughness: 0.35 } : {}), false), dir);
          band.position.copy(M).addScaledVector(dir, off).setY(H);
          partsG.add(band);
        });
      } else addSmoke(M.clone().setY(H + 6));
      return M.setY(H);
    }

    if (p.type === 'diode') {
      // 1N4001 siyah plastik + gri bant, 1N4148 ve zener turuncu cam + siyah bant; bant katot (b) tarafında
      const D = (B.DIODES && B.DIODES[p.model]) || { imax: 1 };
      const H = 7, Lb = Math.max(10, Math.min(18, dist - 10)), glass = p.model !== '1n4001', z = D.vz > 0;
      const ia = M.clone().addScaledVector(dir, -Lb / 2).setY(H), ib = M.clone().addScaledVector(dir, Lb / 2).setY(H);
      legs(a, b, H, ia, ib);
      const hot = !p.burnt && (z ? Math.abs(d.p || 0) > D.pmax : Math.abs(d.i || 0) > D.imax);
      const bodyCol = p.burnt ? '#2a1d14' : glass ? (hot ? '#ff9a3c' : '#e8762c') : (hot ? '#5a3a2a' : '#232323');
      const R = glass ? 3.4 : 4.2;
      const bm = mat(bodyCol, glass && !p.burnt ? { transparent: true, opacity: 0.88, roughness: 0.15, metalness: 0.05 } : hot ? { emissive: '#ff5a1f', emissiveIntensity: 0.5 } : { roughness: 0.45 });
      const body = alongDir(mesh(new THREE.CylinderGeometry(R, R, Lb, 18), bm), dir);
      body.position.copy(M).setY(H);
      partsG.add(body);
      blockAlong(M, dir, Lb / 2, R, H - R, H + R);
      if (!p.burnt) {
        const band = alongDir(mesh(new THREE.CylinderGeometry(R + 0.12, R + 0.12, Lb * 0.16, 18), mat(glass ? '#151515' : '#c9ccd1', glass ? {} : { metalness: 0.5, roughness: 0.4 }), false), dir);
        band.position.copy(M).addScaledVector(dir, Lb * 0.3).setY(H);
        partsG.add(band);
      } else addSmoke(M.clone().setY(H + 6));
      return M.setY(H);
    }

    if (p.type === 'led') {
      const L = B.LEDS[p.color];
      const br = p.burnt ? 0 : B.ledBr(d.i || 0);
      const H = 12;
      block(M.x, M.z, 7.6, 7.6, 0, H + 17);
      legs(a, b, H, M.clone().addScaledVector(dir, -2.6).setY(H), M.clone().addScaledVector(dir, 2.6).setY(H));
      // sönükken koyu ve donuk, yanınca parlak: fark net görünsün
      const lit = br > 0.02;
      const base = new THREE.Color(p.burnt ? '#4a4a4a' : L.col);
      const col = p.burnt ? base : lit ? base.clone().lerp(new THREE.Color('#ffffff'), 0.08 * br) : base.clone().multiplyScalar(0.38);
      const lm = new THREE.MeshStandardMaterial({ color: col, emissive: lit ? base : '#000000', emissiveIntensity: lit ? 0.8 + br * 2.4 : 0, transparent: true, opacity: p.burnt ? 1 : lit ? 0.95 : 0.7, roughness: lit ? 0.1 : 0.35 });
      const rim = mesh(new THREE.CylinderGeometry(7.6, 7.6, 1.6, 24), lm); rim.position.copy(M).setY(H + 0.8);
      const cyl = mesh(new THREE.CylinderGeometry(6.6, 6.6, 9, 24), lm); cyl.position.copy(M).setY(H + 6);
      const dome = mesh(new THREE.SphereGeometry(6.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lm); dome.position.copy(M).setY(H + 10.5);
      partsG.add(rim, cyl, dome);
      if (lit) {
        // içte beyaza yakın sıcak nokta, etrafında hale, masaya düşen renkli ışık
        const core = mesh(new THREE.SphereGeometry(2.6 + br * 1.4, 12, 8), new THREE.MeshBasicMaterial({ color: base.clone().lerp(new THREE.Color('#ffffff'), 0.45) }), false);
        core.position.copy(M).setY(H + 8);
        partsG.add(core);
        partsG.add(glow(L.col, M.clone().setY(H + 9), 50 + br * 80, 0.55 + br * 0.45));
        partsG.add(glow('#ffffff', M.clone().setY(H + 9), 16 + br * 18, 0.35 + br * 0.4));
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, color: L.col, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.35 + br * 0.5, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.copy(M).setY(0.3);
        const ps = 70 + br * 90; pool.scale.set(ps, ps, 1);
        partsG.add(pool);
      }
      if (p.label) { const lb = label(p.label, '#2c3e50', '#fff', 11); lb.position.copy(M).setY(H + 30); partsG.add(lb); }
      if (p.burnt) addSmoke(M.clone().setY(H + 16));
      return M.setY(H + 8);
    }

    if (p.type === 'cap') {
      if (p.value < 1e-6) {
        const H = 7;
        legs(a, b, H, M.clone().addScaledVector(dir, -3).setY(H), M.clone().addScaledVector(dir, 3).setY(H));
        const disc = mesh(new THREE.CylinderGeometry(8.5, 8.5, 3.4, 28), mat('#d9902f', { roughness: 0.6 }));
        disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), perp);
        disc.position.copy(M).setY(H + 8);
        partsG.add(disc);
        block(M.x, M.z, 8.5, 8.5, H, H + 16.5);
        const lb = label(B.t2(p.value * 1e9) + 'n', '#3a2205', '#ffd9a0', 9); lb.position.copy(M).setY(H + 24); partsG.add(lb);
        return M.setY(H + 8);
      }
      const H = 4;
      legs(a, b, H, M.clone().addScaledVector(dir, -3).setY(H), M.clone().addScaledVector(dir, 3).setY(H));
      const can = mesh(new THREE.CylinderGeometry(8, 8, 20, 28), mat('#1f418c', { roughness: 0.35 }));
      can.position.copy(M).setY(H + 10);
      const ang = Math.atan2(-dir.z, dir.x) ; // eksi bacak (b) tarafına şerit
      const stripe = mesh(new THREE.CylinderGeometry(8.15, 8.15, 20, 12, 1, true, ang + Math.PI / 2 - 0.45, 0.9), mat('#c9d4ea'), false);
      stripe.position.copy(can.position);
      const lid = mesh(new THREE.CylinderGeometry(7.6, 7.6, 0.6, 28), METAL); lid.position.copy(M).setY(H + 20.3);
      partsG.add(can, stripe, lid);
      block(M.x, M.z, 8, 8, 0, H + 20.6);
      const lb = label(B.fmtC(p.value).replace(' ', ''), '#2c3e50', '#fff', 9); lb.position.copy(M).setY(H + 34); partsG.add(lb);
      return M.setY(H + 10);
    }

    if (p.type === 'ind') {
      const H = 9, Lb = Math.max(14, Math.min(30, dist - 8));
      legs(a, b, H, M.clone().addScaledVector(dir, -Lb / 2).setY(H), M.clone().addScaledVector(dir, Lb / 2).setY(H));
      const core = alongDir(mesh(new THREE.CylinderGeometry(6.5, 6.5, Lb, 24), mat('#b87333', { metalness: 0.6, roughness: 0.35 })), dir);
      core.position.copy(M).setY(H);
      partsG.add(core);
      blockAlong(M, dir, Lb / 2, 7.5, H - 7.5, H + 7.5);
      const n = Math.max(3, Math.round(Lb / 4));
      for (let i = 0; i < n; i++) {
        const ring = alongDir(mesh(new THREE.TorusGeometry(6.6, 0.9, 6, 24).rotateX(Math.PI / 2), mat('#7a4a1e'), false), dir);
        ring.position.copy(M).addScaledVector(dir, -Lb / 2 + (i + 0.5) * Lb / n).setY(H);
        partsG.add(ring);
      }
      const lb = label(B.fmtL(p.value).replace(' ', ''), '#2c3e50', '#fff', 9); lb.position.copy(M).setY(H + 20); partsG.add(lb);
      return M.setY(H);
    }

    // vdc / sig: kutu şeklinde kaynak
    const isV = p.type === 'vdc';
    const bw = isV ? 30 : 36, bd = isV ? 22 : 26, bh = 16, H = 5;
    legs(a, b, H, M.clone().addScaledVector(dir, -6).setY(H), M.clone().addScaledVector(dir, 6).setY(H), mat(isV ? '#c0392b' : '#2c3e50'), 1.1);
    const topTex = isV
      ? canvasTex(240, 176, (g, w, h) => {
          g.fillStyle = '#2c3238'; g.fillRect(0, 0, w, h);
          g.fillStyle = '#0b0d0e'; roundRect(g, 20, 40, w - 40, h - 80, 14); g.fill();
          g.fillStyle = '#7dff9e'; g.font = '800 64px "Share Tech Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(B.t2(p.value) + 'V', w / 2, h / 2 + 2);
        }, 'vdc' + p.value)
      : canvasTex(288, 208, (g, w, h) => {
          g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h);
          g.strokeStyle = '#2c3e50'; g.lineWidth = 10; g.beginPath();
          for (let x = 0; x <= 160; x += 4) { const X = w / 2 - 80 + x, Y = 80 - Math.sin(x / 160 * Math.PI * 2) * 34; x ? g.lineTo(X, Y) : g.moveTo(X, Y); }
          g.stroke();
          g.fillStyle = '#2c3e50'; roundRect(g, 20, 134, w - 40, 56, 10); g.fill();
          g.fillStyle = '#fff'; g.font = '800 40px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(B.fmtF(p.freq).replace(' ', ''), w / 2, 163);
        }, 'sig' + p.freq);
    const sideM = mat(isV ? '#2c3238' : '#e4e4de');
    const topM = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.6 });
    const box = mesh(new THREE.BoxGeometry(bw, bh, bd), [sideM, sideM, topM, sideM, sideM, sideM]);
    box.position.copy(M).setY(H + bh / 2);
    box.rotation.y = Math.atan2(-dir.z, dir.x);
    partsG.add(box);
    block(M.x, M.z, Math.max(bw, bd) / 2, Math.max(bw, bd) / 2, 0, H + bh);
    const plus = label('+', '#c0392b', '#fff', 9); plus.position.copy(a).addScaledVector(perp, 10).setY(14); partsG.add(plus);
    return M.setY(H + bh);
  }

  function icPart(p, d) {
    const C = B.ICS[p.chip], w = C.n / 2;
    const xa = B.hx(p.a.c) - 13, xb = B.hx(p.a.c + w - 1) + 13, za = B.hy(6) + 5, zb = B.hy(7) - 5;
    const bw = xb - xa, bd = zb - za, y0 = 3, bh = 8;
    // bacaklar
    for (let k = 1; k <= C.n; k++) {
      const q = B.icPin(p, k), x = B.hx(q.c), z = B.hy(q.r), zEdge = q.r === 6 ? za : zb;
      const v = mesh(new THREE.BoxGeometry(2.6, 10, 1), METAL); v.position.set(x, 2, z);
      const hz = mesh(new THREE.BoxGeometry(5, 1, Math.abs(zEdge - z) + 1), METAL); hz.position.set(x, y0 + 3.5, (z + zEdge) / 2);
      partsG.add(v, hz);
    }
    const name = C.name, burnt = !!p.burnt;
    const tex = canvasTex(Math.round(bw * 6), Math.round(bd * 6), (g, W, H) => {
      g.fillStyle = burnt ? '#3a281d' : '#1d1f22'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#3e4349'; g.beginPath(); g.arc(0, H / 2, 30, -Math.PI / 2, Math.PI / 2); g.fill();
      g.fillStyle = '#7b8087'; g.beginPath(); g.arc(13 * 6, H - 36, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = burnt ? '#8a6d5a' : '#e8eaec'; g.font = '600 72px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, W / 2, H / 2 + 4);
    }, 'ic' + p.chip + burnt + bw);
    const sideM = mat(burnt ? '#3a281d' : '#1d1f22', { roughness: 0.7 });
    const box = mesh(new THREE.BoxGeometry(bw, bh, bd), [sideM, sideM, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), sideM, sideM, sideM]);
    box.position.set((xa + xb) / 2, y0 + bh / 2, (za + zb) / 2);
    partsG.add(box);
    st.obs.push({ x0: xa, x1: xb, z0: za, z1: zb, y0: 0, y1: y0 + bh });
    if (d && d.powered) {
      B.outLevels(p, C).forEach((o) => {
        const q = B.icPin(p, o.k);
        const on = o.level, col = on ? '#ff6b3d' : '#4b5563';
        const dot = mesh(new THREE.SphereGeometry(2.6, 12, 8), new THREE.MeshStandardMaterial({ color: col, emissive: on ? col : '#000', emissiveIntensity: on ? 1.6 : 0 }), false);
        dot.position.set(B.hx(q.c), y0 + bh + 0.6, q.r === 6 ? za + 5 : zb - 5);
        partsG.add(dot);
        if (on) partsG.add(glow('#ff6b3d', dot.position.clone().setY(y0 + bh + 3), 14, 0.6));
      });
    }
    if (burnt) addSmoke(new THREE.Vector3((xa + xb) / 2, y0 + bh + 4, (za + zb) / 2));
    return new THREE.Vector3((xa + xb) / 2, y0 + bh, (za + zb) / 2);
  }

  const SEGG = { a: [[-10, -24], [10, -24]], b: [[14, -20], [14, -4]], c: [[14, 4], [14, 20]], d: [[-10, 24], [10, 24]], e: [[-14, 4], [-14, 20]], f: [[-14, -20], [-14, -4]], g: [[-10, 0], [10, 0]] };
  function segPart(p, d) {
    const xa = B.hx(p.a.c) - 13, xb = B.hx(p.a.c + 4) + 13, za = B.hy(6) - 13, zb = B.hy(7) + 13;
    const bw = xb - xa, bd = zb - za, bh = 12, k = 5;
    const br = (s) => (p.burnt || !d || !d.seg ? 0 : B.ledBr(d.seg[s] || 0));
    const tex = canvasTex(Math.round(bw * k), Math.round(bd * k), (g, W, H) => {
      g.fillStyle = p.burnt ? '#2a1d14' : '#19191b'; g.fillRect(0, 0, W, H);
      const cx = (bw / 2 - 6) * k, cy = (bd / 2) * k;
      g.lineCap = 'round'; g.lineWidth = 6 * k;
      for (const [s, [[x1, y1], [x2, y2]]] of Object.entries(SEGG)) {
        const b = br(s);
        g.strokeStyle = b > 0.02 ? `rgba(255,59,48,${0.45 + 0.55 * b})` : '#3d1717';
        g.beginPath(); g.moveTo(cx + x1 * k, cy + y1 * k); g.lineTo(cx + x2 * k, cy + y2 * k); g.stroke();
      }
      const bdp = br('dp'); g.fillStyle = bdp > 0.02 ? '#ff3b30' : '#3d1717';
      g.beginPath(); g.arc(cx + 24 * k, cy + 25 * k, 3.4 * k, 0, Math.PI * 2); g.fill();
    });
    const sideM = mat(p.burnt ? '#2a1d14' : '#19191b', { roughness: 0.6 });
    const topM = new THREE.MeshBasicMaterial({ map: tex });
    const box = mesh(new THREE.BoxGeometry(bw, bh, bd), [sideM, sideM, topM, sideM, sideM, sideM]);
    box.userData.tex = tex;
    box.position.set((xa + xb) / 2, bh / 2 + 1, (za + zb) / 2);
    partsG.add(box);
    st.obs.push({ x0: xa, x1: xb, z0: za, z1: zb, y0: 0, y1: bh + 1 });
    const any = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].some((s) => br(s) > 0.02);
    if (any) partsG.add(glow('#ff3b30', new THREE.Vector3((xa + xb) / 2 - 6, bh + 4, (za + zb) / 2), 70, 0.35));
    if (p.burnt) addSmoke(new THREE.Vector3((xa + xb) / 2, bh + 6, (za + zb) / 2));
    return new THREE.Vector3((xa + xb) / 2, bh, (za + zb) / 2);
  }

  // potansiyometre: 3 bacak yan yana, mavi gövde 1. bacak tarafından bakınca sürgünün konumunu gösteren beyaz topuz
  function potPart(p, d) {
    const y0 = 4, Hb = 14, z0 = B.hy(p.a.r), zb = z0 - 6, xa = B.hx(p.a.c), xb = B.hx(p.b.c), xm = (xa + xb) / 2, W = xb - xa + 18;
    const pos = Math.min(1, Math.max(0, typeof p.pos === 'number' ? p.pos : 0.5));
    const hot = !p.burnt && Math.max(Math.abs(d.i12 || 0), Math.abs(d.i23 || 0)) > Math.sqrt(0.25 / p.value);
    [xa, xm, xb].forEach((x) => { const pin = mesh(new THREE.CylinderGeometry(0.9, 0.9, 9, 8), METAL, false); pin.position.set(x, -0.5, z0); partsG.add(pin); });
    const body = mesh(new THREE.BoxGeometry(W, Hb, 24), mat(p.burnt ? '#2a1d14' : hot ? '#e8742c' : '#2f6fd6', hot ? { emissive: '#ff5a1f', emissiveIntensity: 0.5 } : { roughness: 0.5 }));
    body.position.set(xm, y0 + Hb / 2, zb); partsG.add(body);
    block(xm, zb, W / 2, 12, 0, y0 + Hb + 5);
    const knob = mesh(new THREE.CylinderGeometry(9, 9, 4, 28), mat(p.burnt ? '#4a4a4a' : '#f4f4f0', { roughness: 0.4 }));
    knob.position.set(xm, y0 + Hb + 2, zb); partsG.add(knob);
    const ang = (-135 + 270 * pos) * Math.PI / 180;
    const slot = mesh(new THREE.BoxGeometry(2.2, 1.2, 7.5), mat('#2c3e50'), false);
    slot.position.set(xm + Math.sin(ang) * 3.6, y0 + Hb + 4.3, zb - Math.cos(ang) * 3.6); slot.rotation.y = Math.PI - ang; partsG.add(slot);
    if (p.burnt) addSmoke(new THREE.Vector3(xm, y0 + Hb + 8, zb));
    return new THREE.Vector3(xm, y0 + Hb, zb);
  }

  function swPart(p) {
    const x = B.hx(p.a.c), z = B.hy(p.a.r);
    const on = !!p.on;
    const tex = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = on ? '#ff5a3c' : '#4a5058'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.font = '800 84px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(on ? '1' : '0', w / 2, h / 2 + 4);
    }, 'sw' + on);
    const sideM = mat(on ? '#d9472c' : '#3b4047');
    const box = mesh(new THREE.BoxGeometry(20, 10, 20), [sideM, sideM, new THREE.MeshStandardMaterial({ map: tex }), sideM, sideM, sideM]);
    box.position.set(x, 5, z);
    box.userData.swId = p.id;
    partsG.add(box);
    block(x, z, 10, 10, 0, 10);
    const pin = mesh(new THREE.CylinderGeometry(1, 1, 6, 8), METAL); pin.position.set(x, -1, z); partsG.add(pin);
    if (p.label) { const lb = label(p.label, '#2c3e50', '#fff', 11); lb.position.set(x, 26, z); partsG.add(lb); }
    return new THREE.Vector3(x, 10, z);
  }

  // ---------- multimetre ----------
  // Breadboard'un önünde, masada durur. Ekranı 2D multimetreyle aynı değeri gösterir; dokununca kademe değişir.
  const MODES = [['off', 'KAPALI'], ['V', 'V⎓'], ['A', 'mA⎓'], ['O', 'Ω'], ['Vac', 'V~'], ['Aac', 'mA~']];
  const MW = 96, ML = 168, MH = 22, MY = -16; // genişlik, boy, kalınlık, masanın yüksekliği
  // yan görünümde (telefon dik) multimetre 90° döner ki yazıları düz okunsun
  function meterLocal(x, y, z) {
    const c = meterPos();
    return st.face ? new THREE.Vector3(c.x + z, y, c.z - x) : new THREE.Vector3(c.x + x, y, c.z + z);
  }
  // multimetre devrenin önünde durur: parçaların ortalama sütununa göre yerleşir
  function meterPos() {
    const xs = B.S.parts.flatMap((p) => [p.a, p.b]).map((q) => B.hx(q.c));
    const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : center().x;
    return new THREE.Vector3(Math.min(B.BW() - 70, Math.max(70, cx)), MY, 348 + 130);
  }
  function meterModel() {
    const c = meterPos(), m = B.S.meter, rd = B.dmmRead();
    const mi = Math.max(0, MODES.findIndex((x) => x[0] === m.mode));
    const k = 4, W = MW * k, L = ML * k;
    const tex = new THREE.CanvasTexture((() => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = L;
      const g = cv.getContext('2d');
      g.fillStyle = '#f2b705'; g.fillRect(0, 0, W, L);
      g.fillStyle = '#2b2f33'; roundRect(g, 14, 14, W - 28, L - 28, 26); g.fill();
      // ekran
      g.fillStyle = '#9fb48e'; roundRect(g, 34, 40, W - 68, 150, 14); g.fill();
      g.fillStyle = '#1b2414'; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
      g.font = '700 78px "Share Tech Mono", monospace';
      g.fillText(m.mode === 'off' ? '' : rd.big || '', W - 92, 158);
      g.font = '700 38px Archivo, sans-serif'; g.fillText(rd.unit || '', W - 46, 160);
      g.textAlign = 'left'; g.font = '600 26px Archivo, sans-serif'; g.fillText(MODES[mi][1], 50, 74);
      // kademe anahtarı
      const cx = W / 2, cy = 380, R = 78;
      MODES.forEach(([, lab], i) => {
        const a = -Math.PI / 2 + (i - (MODES.length - 1) / 2) * 0.5;
        g.fillStyle = i === mi ? '#ffd34d' : '#d7dde2'; g.font = (i === mi ? '800 ' : '600 ') + '22px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(lab, cx + Math.cos(a) * (R + 40), cy + Math.sin(a) * (R + 40) + 18);
      });
      g.fillStyle = '#16191c'; g.beginPath(); g.arc(cx, cy + 18, R, 0, Math.PI * 2); g.fill();
      const a = -Math.PI / 2 + (mi - (MODES.length - 1) / 2) * 0.5;
      g.strokeStyle = '#ffd34d'; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath();
      g.moveTo(cx - Math.cos(a) * 40, cy + 18 - Math.sin(a) * 40); g.lineTo(cx + Math.cos(a) * (R - 10), cy + 18 + Math.sin(a) * (R - 10)); g.stroke();
      // girişler
      [['COM', '#1c1c1c', W * 0.33], ['VΩmA', '#d8321f', W * 0.67]].forEach(([t, col, x]) => {
        g.fillStyle = col; g.beginPath(); g.arc(x, L - 110, 30, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#000'; g.beginPath(); g.arc(x, L - 110, 13, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#d7dde2'; g.font = '600 24px Archivo, sans-serif'; g.textAlign = 'center'; g.fillText(t, x, L - 55);
      });
      return cv;
    })());
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const side = mat('#f2b705', { roughness: 0.6 });
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
    const box = mesh(new THREE.BoxGeometry(MW, MH, ML), [side, side, top, side, side, side]);
    box.position.set(c.x, MY + MH / 2, c.z);
    if (st.face) box.rotation.y = Math.PI / 2;
    box.userData.meter = true; box.userData.tex = tex;
    partsG.add(box);
    const jy = MY + MH + 1, jz = ML / 2 - 110 / k;
    return { red: meterLocal(MW * 0.17, jy, jz), black: meterLocal(-MW * 0.17, jy, jz) };
  }

  // prob: q bir delikse ucu oraya takılı; null ise multimetrenin yanında masada yatar
  const probeG = {};
  // parmakla kolay tutulsun diye probun etrafında görünmeyen kalın bir tutma alanı
  const HITMAT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  // at: prob elde taşınıyorsa parmağın altındaki nokta (prob havada, deliğe takılı değil)
  function probe(k, q = B.getProbe(k), jacks = st.jacks, at = null) {
    if (probeG[k]) { probeG[k].traverse((o) => o.geometry && o.geometry.dispose()); partsG.remove(probeG[k]); probeG[k] = null; }
    const isDmm = k === 'red' || k === 'black';
    if (!q && !at && !isDmm) { drawCables(); return; }
    const [col, lab] = B.PROBES[k];
    const m = mat(col, { roughness: 0.4 });
    const G = new THREE.Group();
    let top, topDir;
    if (q || at) {
      const x = q ? B.hx(q.c) : at.x, z = q ? B.hy(q.r) : at.z, L = q ? 0 : 16; // elde taşınırken biraz havada
      const tip = mesh(new THREE.CylinderGeometry(0.9, 0.9, 10, 8), METAL); tip.position.set(x, 3 + L, z);
      const rod = mesh(new THREE.CylinderGeometry(3.4, 3.4, 44, 16), m);
      rod.position.set(x - 6, 30 + L, z + 6); rod.rotation.set(0.2, 0, 0.2);
      const guard = mesh(new THREE.CylinderGeometry(5.5, 5.5, 3, 16), m); guard.position.set(x - 2.2, 9.5 + L, z + 2.2); guard.rotation.copy(rod.rotation);
      const lb = label(lab, col, '#fff', 11); lb.position.set(x - 8, 66 + L, z + 8);
      G.add(tip, rod, guard, lb);
      top = new THREE.Vector3(x - 10, 52 + L, z + 10);
      topDir = new THREE.Vector3(-0.2, 1, 0.2).normalize(); // sapın doğrultusu
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 60, 8), HITMAT); hit.position.copy(rod.position); hit.rotation.copy(rod.rotation); G.add(hit);
    } else {
      // masada yatan prob
      const dx = k === 'red' ? MW / 2 + 22 : -MW / 2 - 22;
      const base = meterLocal(dx, MY + 3.6, -10), fwd = meterLocal(dx, MY + 3.6, -11).sub(base).normalize();
      const rod = alongDir(mesh(new THREE.CylinderGeometry(3.4, 3.4, 44, 16), m), fwd);
      rod.position.copy(base);
      const tip = alongDir(mesh(new THREE.CylinderGeometry(0.9, 0.9, 12, 8), METAL), fwd);
      tip.position.copy(base).addScaledVector(fwd, 28);
      G.add(rod, tip);
      top = base.clone().addScaledVector(fwd, -22);
      topDir = fwd.clone().negate();
      const hit = alongDir(new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 70, 8), HITMAT), fwd); hit.position.copy(base).addScaledVector(fwd, 6); G.add(hit);
    }
    let end;
    if (isDmm && jacks) end = jacks[k];
    else end = top.clone().add(new THREE.Vector3(-90, -66, 250));
    // kablo: probun sapından sapın doğrultusunda çıkar, yumuşak bir kavisle iner, girişteki fişe dik oturur (kırılma yok)
    const up = new THREE.Vector3(0, 1, 0), PLUG = 9;
    const plugTop = end.clone().addScaledVector(up, PLUG);
    const kb = THREE.MathUtils.clamp(top.distanceTo(plugTop) * 0.4, 18, 70);
    const bez = new THREE.CubicBezierCurve3(top, top.clone().addScaledVector(topDir, kb), plugTop.clone().addScaledVector(up, kb), plugTop);
    // eşit aralıklı noktalar: fizik çözümünde kabloların birbirinin içinden kaçmaması için sık olmalı
    const cpts = bez.getSpacedPoints(THREE.MathUtils.clamp(Math.ceil(bez.getLength() / 2.5), 24, 220));
    if (isDmm && jacks) { // girişe takılı muz fiş
      const plug = mesh(new THREE.CylinderGeometry(3, 3.4, PLUG, 16), mat(col, { roughness: 0.35 }));
      plug.position.copy(end).addScaledVector(up, PLUG / 2);
      G.add(plug);
    }
    // akış halkaları kablonun tam kavisini izlesin diye: uçtan kabloya, kablo boyunca girişe kadar olan noktalar
    const tipP = q || at ? new THREE.Vector3(q ? B.hx(q.c) : at.x, (q ? 3 : 19), q ? B.hy(q.r) : at.z) : null;
    st.cRest = st.cRest || {};
    st.cRest[k] = { pts: cpts, m, G, tipP, end };
    G.traverse((o) => { o.userData.probe = k; });
    partsG.add(G); probeG[k] = G;
    drawCables();
  }
  // bütün prob kabloları birlikte çözülür: birbirine, devre kablolarına, parçalara ve breadboard'a değer, iç içe geçmez
  function drawCables() {
    const ks = Object.keys(probeG).filter((k) => probeG[k] && st.cRest && st.cRest[k] && st.cRest[k].G === probeG[k]);
    // sadece prob kablolarının yakınındaki devre kablosu noktaları (telefonda sürüklerken hızlı kalsın)
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    ks.forEach((k) => st.cRest[k].pts.forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }));
    const fixed = [].concat(...(st.wirePts || [])).filter((q) => q.x > x0 - 30 && q.x < x1 + 30 && q.y > y0 - 30 && q.y < y1 + 30 && q.z > z0 - 30 && q.z < z1 + 30);
    const obs = [...(st.obs || []), { x0: 0, x1: B.BW(), z0: 0, z1: 348, y0: -14, y1: 0 }];
    const sol = solveCables(ks.map((k) => ({ pts: st.cRest[k].pts, r: 1.6 })), fixed, obs);
    st.cable = {};
    ks.forEach((k, i) => {
      const c = st.cRest[k], pts = sol[i];
      if (c.mesh) { c.mesh.geometry.dispose(); c.G.remove(c.mesh); }
      c.mesh = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), Math.min(440, pts.length * 2), 1.6, 8, false), c.m);
      c.mesh.userData.probe = k;
      c.G.add(c.mesh);
      st.cable[k] = c.tipP ? [c.tipP, ...pts, c.end] : null;
    });
  }

  // ---------- akış: akım yönünde kayan küçük toplar ----------
  // Hız akımla artar. Kısa devre yolunda toplar kırmızı, sık ve çok hızlıdır; yol kırmızı yanıp söner.
  const FLOW_MAX = 900;
  const flowOk = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.2, 6, 18), new THREE.MeshBasicMaterial({ color: '#ffe14d' }), FLOW_MAX);
  const flowBad = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.26, 6, 18), new THREE.MeshBasicMaterial({ color: '#ff2a1a' }), FLOW_MAX);
  // voltmetrenin çok küçük akımı (≈0,5 µA): daha ince, soluk, seyrek ve yavaş halkalar
  const flowTiny = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.14, 6, 18), new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.75 }), FLOW_MAX);
  [flowOk, flowBad, flowTiny].forEach((m) => { m.count = 0; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); });
  st.flow = []; st.flowGlow = [];
  // akış halkaları kabloyu ve parçayı dışarıdan sarar: h gövde ekseninin yüksekliği, R gövdeyi saran halkanın yarıçapı
  const LEADH = { res: 8, led: 16, cap: 14, ind: 8, vdc: 10 };
  const BODYR = { res: 6.6, led: 9.5, cap: 10, ind: 8.6, vdc: 13 };
  function buildFlow() {
    st.flow = []; st.flowGlow = [];
    const S = B.S;
    if (!B.flow) return;
    // koruma kısa devrede gücü keser; o zaman kısa devre anındaki akımlarla sadece kısa devre yolunu göster
    const onlyShort = !S.supply.on && B.ui.short && B.ui.shortRes;
    const res = onlyShort ? B.ui.shortRes : B.ui.res;
    if ((!S.supply.on && !onlyShort) || !res || !res.parts) return;
    const bad = new Set([...(B.ui.danger || []), ...((B.ui.short && B.ui.short.ids) || [])]);
    const keep = (id) => !onlyShort || bad.has(id);
    // voltmetre ~10 MΩ gibi davranır: içinden ve onunla seri parçalardan çok küçük bir akım geçer (2D'dekiyle aynı kurallar)
    const mt = S.meter, vm = !onlyShort && mt.mode === 'V' && mt.red && mt.black && res.meter && Math.abs(res.meter.v || 0) >= 0.1 ? res.meter.v * 1e-7 : 0;
    const flows = (i) => Math.abs(i) >= 1e-5 || (vm && Math.abs(i) >= Math.max(1e-7, Math.abs(vm) * 0.5));
    // rad(nokta): o noktada halkanın yarıçapı (kabloyu ya da gövdeyi dışarıdan saracak kadar)
    const add = (pts, i, hz, rad = () => WIRE_R + 1, tiny = false) => {
      if (pts.length < 2) return;
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const len = curve.getLength();
      if (len < 1) return;
      // tiny === 'meter': multimetrenin kablolarındaki halkalar, çok yavaş ve daha da seyrek
      const spd = tiny === 'meter' ? 2 : tiny ? 7 * 1.3 : (18 + 32 * Math.log10(1 + Math.abs(i) / 1e-4)) * 1.3 * (hz ? 3 : 1);
      const n = Math.max(tiny ? 1 : 2, Math.min(70, Math.floor(len / (tiny === 'meter' ? 84 : tiny ? 42 : hz ? 6 : 14))));
      const samp = curve.getSpacedPoints(Math.max(8, Math.ceil(len / 2)));
      st.flow.push({ samp, rad: samp.map(rad), spd, len, n, hz, tiny });
      if (hz) { // kısa devre yolunun etrafında yanıp sönen kırmızı parıltı
        const g = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, Math.ceil(len / 4)), 4.2, 8, false),
          new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
        partsG.add(g); st.flowGlow.push(g);
      }
    };
    // kablolar: fizikle çözülmüş eğrinin üstünden
    st.wires.forEach((w, k) => {
      const d = res.parts[w.id]; if (!keep(w.id) || !d || !flows(d.i)) return;
      let pts = [...st.wirePts[k], w.b.clone().setY(1.2)];
      if (d.i < 0) pts = pts.reverse();
      add(pts, d.i, bad.has(w.id), undefined, Math.abs(d.i) < 1e-5);
    });
    // iki bacaklı parçalar: bacaktan yukarı, gövdenin içinden, öbür bacaktan aşağı
    for (const p of S.parts) {
      if (!LEADH[p.type] || p.burnt) continue;
      const d = res.parts[p.id]; if (!keep(p.id) || !d || !flows(d.i)) continue;
      const fwd = p.type === 'vdc' ? d.i < 0 : d.i > 0;
      const A = fwd ? p.a : p.b, Bq = fwd ? p.b : p.a, h = LEADH[p.type];
      const a = new THREE.Vector3(B.hx(A.c), 1.5, B.hy(A.r)), b = new THREE.Vector3(B.hx(Bq.c), 1.5, B.hy(Bq.r));
      const mid = a.clone().lerp(b, 0.5).setY(h), half = Math.min(14, a.distanceTo(b) * 0.3), R = BODYR[p.type];
      add([a, a.clone().setY(h), mid, b.clone().setY(h), b], d.i, bad.has(p.id),
        (q) => (Math.hypot(q.x - mid.x, q.z - mid.z) < half && q.y > h * 0.6 ? R : 1.8), Math.abs(d.i) < 1e-5);
    }
    // voltmetre: küçük akım kırmızı probdan multimetrenin içinden siyah proba geçer
    if (vm && st.jacks && st.cable && st.cable.red && st.cable.black) {
      let pts = [...st.cable.red, ...[...st.cable.black].reverse()];
      if (vm < 0) pts = pts.reverse();
      add(pts, vm, false, () => 3.4, 'meter');
    }
    // ampermetre: akım kırmızı probdan multimetrenin içinden siyah proba geçer
    const m = S.meter, mi = res.meter && res.meter.i;
    // ampermetre kısa devresinde (probların kaynağa doğrudan değmesi) yol multimetrenin içinden geçer
    if ((!onlyShort || Math.abs(mi || 0) > 0.2) && m.mode === 'A' && m.red && m.black && st.jacks && Math.abs(mi || 0) > 1e-5) {
      // kırmızı probun ucu → kırmızı kablo boyunca → multimetrenin içinden → siyah kablo boyunca → siyah probun ucu
      const cr = st.cable && st.cable.red, cb = st.cable && st.cable.black;
      if (!cr || !cb) return;
      let pts = [...cr, ...[...cb].reverse()];
      if (mi < 0) pts = pts.reverse();
      add(pts, mi, Math.abs(mi) > 0.2 || bad.has('meter'), () => 3.4);
    }
  }
  const Z = new THREE.Vector3(0, 0, 1), TQ = new THREE.Quaternion(), TS = new THREE.Vector3(), TD = new THREE.Vector3();
  function animateFlow(t) {
    let a = 0, b = 0, c = 0;
    const M = new THREE.Matrix4(), P = new THREE.Vector3();
    for (const f of st.flow) {
      const ph = ((t * f.spd) / f.len) % 1, N = f.samp.length - 1;
      for (let k = 0; k < f.n; k++) {
        const u = ((k / f.n + ph) % 1) * N, i0 = Math.floor(u), fr = u - i0;
        const i1 = Math.min(N, i0 + 1);
        P.copy(f.samp[i0]).lerp(f.samp[i1], fr);
        // halka akış yönüne dik durur (yolu sarar)
        TD.subVectors(f.samp[Math.min(N, i0 + 2)], f.samp[Math.max(0, i0 - 1)]);
        if (TD.lengthSq() < 1e-6) TD.set(0, 1, 0);
        TQ.setFromUnitVectors(Z, TD.normalize());
        const r = f.rad[i0] + (f.rad[i1] - f.rad[i0]) * fr;
        M.compose(P, TQ, TS.set(r, r, r));
        if (f.hz) { if (b < FLOW_MAX) flowBad.setMatrixAt(b++, M); } else if (f.tiny) { if (c < FLOW_MAX) flowTiny.setMatrixAt(c++, M); } else if (a < FLOW_MAX) flowOk.setMatrixAt(a++, M);
      }
    }
    flowOk.count = a; flowBad.count = b; flowTiny.count = c;
    flowOk.instanceMatrix.needsUpdate = true; flowBad.instanceMatrix.needsUpdate = true; flowTiny.instanceMatrix.needsUpdate = true;
    if (b) { const k = 0.5 + 0.5 * Math.sin(t * 12); flowBad.material.color.setRGB(1, 0.16 + 0.6 * k, 0.1 + 0.5 * k); }
    for (const g of st.flowGlow) g.material.opacity = 0.15 + 0.45 * (0.5 + 0.5 * Math.sin(t * 12));
  }

  // bütün kabloları birlikte çöz, sonra çiz. Kablolar ve parçalar değişmediyse eski çözümü kullan.
  function drawWires() {
    const k = JSON.stringify([st.wires.map((w) => [w.a.x, w.a.z, w.b.x, w.b.z]), st.obs]);
    if (k !== st.wireKey) { st.wireKey = k; st.wirePts = solveWires(st.wires, st.obs); }
    st.wires.forEach((w, i) => {
      const pts = st.wirePts[i];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const t = mesh(new THREE.TubeGeometry(curve, Math.min(480, pts.length * 3), WIRE_R, 10, false), mat(w.col, { roughness: 0.45 }));
      t.userData.pid = w.id;
      partsG.add(t);
    });
  }

  function rebuild() {
    partsG.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.userData.tex) o.userData.tex.dispose();
      if (o.userData.meter) o.material[2].dispose(); // her yenilemede yeni ekran malzemesi oluşuyor
      if (o.isSprite && o.material.map === smokeTex) o.material.dispose();
    });
    partsG.clear();
    st.smoke = []; st.danger = []; st.wires = []; st.obs = [];
    const S = B.S, res = B.ui.res, danger = B.ui.danger || [];
    if (B.cols() !== st.cols) { st.cols = B.cols(); buildBoard(); }
    for (const p of S.parts) {
      const d = (res && res.parts && res.parts[p.id]) || { i: 0, v: 0, p: 0 };
      let at;
      const n0 = partsG.children.length;
      if (p.type === 'ic') at = icPart(p, d);
      else if (p.type === 'seg') at = segPart(p, d);
      else if (p.type === 'sw') at = swPart(p);
      else if (p.type === 'pot') at = potPart(p, d);
      else at = twoLead(p, d);
      for (let i = n0; i < partsG.children.length; i++) partsG.children[i].userData.pid = p.id;
      // kablonun yolu fizikle çizildiği için ortası bir şey anlatmaz: takılı olduğu iki deliği halkaya al
      if (danger.includes(p.id) && p.type === 'wire') [p.a, p.b].forEach((q) => addDanger(P(q.r, q.c, 1), 9));
      else if (danger.includes(p.id) && at) addDanger(at.clone().setY(1), p.type === 'ic' || p.type === 'seg' || p.type === 'pot' ? 40 : 18);
    }
    drawWires();
    for (const k in probeG) probeG[k] = null;
    st.jacks = meterModel();
    Object.keys(B.PROBES).forEach((k) => probe(k));
    buildFlow();
    const fb = host.querySelector('#v3dFlow');
    if (fb) { fb.setAttribute('aria-pressed', B.flow); fb.textContent = B.flow ? 'Akışı gizle' : 'Akışı göster'; }
    updatePowerBtn();
  }

  function signature() {
    const S = B.S, res = B.ui.res;
    const live = S.parts.map((p) => {
      const d = res && res.parts && res.parts[p.id];
      if (!d) return 0;
      return [Math.round((d.i || 0) * 2e4), d.p > B.PMAX ? 1 : 0, d.powered ? 1 : 0, d.seg ? Object.values(d.seg).map((x) => Math.round(x * 2e4)).join() : ''];
    });
    return JSON.stringify([B.cols(), S.parts, live, S.meter.red, S.meter.black, S.meter.mode, B.dmmRead(), S.scope.ch1, S.scope.ch2, B.ui.danger, S.supply.on, B.flow, !!B.ui.short]);
  }

  // ---------- kamera ----------
  // Devrenin kapladığı alanı bul, kamera ona odaklansın. Boşsa bütün breadboard.
  function focusBox() {
    const pts = [];
    for (const p of B.S.parts) for (const q of B.pinsOf(p)) pts.push(q);
    Object.keys(B.PROBES).forEach((k) => { const q = B.getProbe(k); if (q) pts.push(q); });
    if (!pts.length) { const z1 = meterPos().z + ML / 2; return { T: new THREE.Vector3(B.BW() / 2, 0, z1 / 2), hw: B.BW() / 2, hd: z1 / 2 }; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of pts) { const x = B.hx(q.c), z = B.hy(q.r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    // multimetre ve yanında bekleyen problar her zaman görünsün (3D'de doğrudan alınabilsinler)
    { const m = meterPos(); x0 = Math.min(x0, m.x - MW / 2 - 40); x1 = Math.max(x1, m.x + MW / 2 + 40); z1 = Math.max(z1, m.z + ML / 2); }
    const pad = 45;
    const hw = Math.max(130, (x1 - x0) / 2 + pad), hd = Math.max(90, (z1 - z0) / 2 + pad);
    return { T: new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), hw, hd };
  }
  function fitDist(hw, hd, kind) {
    const vf = THREE.MathUtils.degToRad(cam.fov / 2), hf = Math.atan(Math.tan(vf) * cam.aspect);
    // yandan bakınca breadboard'un uzun kenarı ekranda dikey durur
    const across = kind === 'side' ? hd : hw, deep = kind === 'side' ? hw : hd;
    const tilt = kind === 'top' ? 1 : 0.8;
    return Math.max(across / Math.tan(hf), (deep * tilt) / Math.tan(vf)) + 30;
  }
  function view(kind, animate = true) {
    const face = kind === 'side' ? 1 : 0;
    if (face !== st.face) { st.face = face; st.sig = ''; st.dirty = true; }
    const zEnd = meterPos().z + ML / 2;
    const { T, hw, hd } = kind === 'all' ? { T: new THREE.Vector3(B.BW() / 2, 0, zEnd / 2), hw: B.BW() / 2, hd: zEnd / 2 } : focusBox();
    const dirs = { front: new THREE.Vector3(0, 0.75, 0.66), all: new THREE.Vector3(0, 0.75, 0.66), top: new THREE.Vector3(0, 1, 0.001), side: new THREE.Vector3(0.66, 0.75, 0.001) };
    const dir = dirs[kind].clone().normalize();
    const to = T.clone().addScaledVector(dir, fitDist(hw, hd, kind));
    if (!animate) { st.tween = null; cam.position.copy(to); ctl.target.copy(T); ctl.update(); return; }
    st.tween = { t0: performance.now(), fromP: cam.position.clone(), toP: to, fromT: ctl.target.clone(), toT: T };
  }

  // ---------- arayüz ----------
  const powerBtn = document.getElementById('v3dPower');
  const spinBtn = host.querySelector('[data-v3d="spin"]');
  function updatePowerBtn() {
    const on = B.S.supply.on;
    powerBtn.textContent = on ? 'Gücü kapat' : 'Gücü aç';
    powerBtn.setAttribute('aria-pressed', on);
  }
  host.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'v3dClose') { if (history.state && history.state.v3d) history.back(); else hide(); return; }
    if (t.id === 'v3dPower') { B.power(); return; }
    if (t.id === 'v3dFlow') { B.setFlow(!B.flow); return; }
    if (t.dataset.mode) { setMode(t.dataset.mode); return; }
    const v = t.dataset.v3d;
    if (v === 'spin') { ctl.autoRotate = !ctl.autoRotate; t.setAttribute('aria-pressed', ctl.autoRotate); return; }
    if (v) { ctl.autoRotate = false; spinBtn.setAttribute('aria-pressed', false); view(v); }
  });
  window.addEventListener('popstate', () => { if (st.open) hide(); });
  window.addEventListener('sdm-render', () => { st.dirty = true; });

  // iki mod: kamera (tek parmak döndürür) ve taşıma (tek parmak parçayı sürükler). İki parmak her iki modda yakınlaştırır/kaydırır.
  const modeBtns = host.querySelectorAll('[data-mode]');
  const ROT_TOUCH = ctl.touches.ONE, ROT_MOUSE = ctl.mouseButtons.LEFT;
  function setMode(m) {
    st.mode = m;
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m));
    ctl.touches.ONE = m === 'cam' ? ROT_TOUCH : -1;
    ctl.mouseButtons.LEFT = m === 'cam' ? ROT_MOUSE : -1;
    if (m === 'move') { ctl.autoRotate = false; spinBtn.setAttribute('aria-pressed', false); }
  }
  setMode('cam');

  // anahtarlara dokununca 0/1 değişsin; taşıma modunda parçayı sürükleyince taşınır
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let down = null, hold = null, nPtr = 0;
  function rayAt(e) {
    const r = cv.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
  }
  function nearestHole(x, z) {
    const pitch = B.hx(1) - B.hx(0);
    const c = Math.max(0, Math.min(B.cols() - 1, Math.round((x - B.hx(0)) / pitch)));
    let r = 0, best = 1e9;
    for (let i = 0; i < 14; i++) { const dd = Math.abs(B.hy(i) - z); if (dd < best) { best = dd; r = i; } }
    return { r, c };
  }
  function boardPoint(e) { rayAt(e); const v = new THREE.Vector3(); return ray.ray.intersectPlane(boardPlane, v) ? v : null; }

  // hedef deliği gösteren halka: yeşil = bırakılabilir, kırmızı = bırakılamaz
  const ringOk = new THREE.MeshBasicMaterial({ color: '#2ecc71', transparent: true, opacity: 0.9, depthTest: false });
  const ringBad = new THREE.MeshBasicMaterial({ color: '#ff3b1f', transparent: true, opacity: 0.9, depthTest: false });
  const marker = new THREE.Mesh(new THREE.TorusGeometry(8, 1.6, 8, 32), ringOk);
  marker.rotation.x = -Math.PI / 2; marker.renderOrder = 10; marker.visible = false;
  scene.add(marker);

  function startDrag() {
    const h = hold; hold = null;
    if (!h) return;
    if (h.probe) {
      const q = B.getProbe(h.probe);
      // dokunulduğu anda prob kalkar ve parmağı takip eder
      st.drag = { probe: h.probe, to: q ? { r: q.r, c: q.c } : null, at: q ? null : h.at, valid: true };
      ctl.enabled = false; down = null;
      try { navigator.vibrate && navigator.vibrate(15); } catch (err) {}
      showDrag();
      return;
    }
    const p = B.S.parts.find((q) => q.id === h.pid);
    if (!p) return;
    const objs = partsG.children.filter((o) => o.userData.pid === h.pid && (!h.end || o.userData.end === h.end));
    const grab = h.end ? { ...p[h.end] } : nearestHole(h.at.x, h.at.z);
    st.drag = { pid: h.pid, end: h.end, fixRow: p.type === 'ic' || p.type === 'seg', grab, to: grab, valid: true, objs, base: objs.map((o) => o.position.clone()) };
    ctl.enabled = false; ctl.autoRotate = false; spinBtn.setAttribute('aria-pressed', false);
    down = null;
    try { navigator.vibrate && navigator.vibrate(15); } catch (err) {}
    showDrag();
  }
  function showDrag() {
    const D = st.drag;
    if (D.probe) {
      probe(D.probe, D.to, st.jacks, D.to ? null : D.at);
      marker.material = ringOk; marker.visible = !!D.to;
      if (D.to) marker.position.set(B.hx(D.to.c), 0.6, B.hy(D.to.r));
      return;
    }
    const dx = B.hx(D.to.c) - B.hx(D.grab.c), dz = B.hy(D.to.r) - B.hy(D.grab.r);
    D.objs.forEach((o, i) => o.position.copy(D.base[i]).add(new THREE.Vector3(dx, 5, dz)));
    marker.material = D.valid ? ringOk : ringBad;
    marker.position.set(B.hx(D.to.c), 0.6, B.hy(D.to.r));
    marker.visible = true;
  }
  function endDrag(drop) {
    const D = st.drag; st.drag = null;
    marker.visible = false; ctl.enabled = true;
    if (!D) return;
    if (D.probe) {
      const q = B.getProbe(D.probe), same = (q && D.to && q.r === D.to.r && q.c === D.to.c) || (!q && !D.to);
      if (!drop || same || !B.setProbeAt(D.probe, D.to)) probe(D.probe);
      else if (D.to && (D.probe === 'red' || D.probe === 'black') && B.S.meter.mode === 'off') {
        // multimetre kapalıyken prob takılırsa volt kademesine geç ki ekranda hemen bir şey görünsün
        B.meterMode('V'); B.toast('Multimetre V⎓ kademesine alındı. Değiştirmek için multimetreye dokun.');
      }
      st.dirty = true;
      return;
    }
    const dr = D.to.r - D.grab.r, dc = D.to.c - D.grab.c;
    let ok = false;
    if (drop && (dr || dc) && D.valid) ok = D.end ? B.moveEnd(D.pid, D.end, D.to) : B.move(D.pid, dr, dc);
    if (!ok) {
      D.objs.forEach((o, i) => o.position.copy(D.base[i]));
      if (drop && (dr || dc)) B.toast('Buraya bırakılamaz, parça eski yerine döndü');
    }
    st.dirty = true;
  }

  cv.addEventListener('pointerdown', (e) => {
    nPtr++;
    if (nPtr > 1) { clearTimeout(hold && hold.timer); hold = null; if (st.drag) endDrag(false); return; } // iki parmak: yakınlaştırma
    down = { x: e.clientX, y: e.clientY, t: performance.now() }; ctl.autoRotate = false; spinBtn.setAttribute('aria-pressed', false); st.tween = null;
    rayAt(e);
    const all = ray.intersectObjects(partsG.children, true);
    const ph = all.find((x) => x.object.userData.probe);
    if (ph && st.mode === 'move' && (!all[0] || all[0].object.userData.probe || all[0].distance > ph.distance - 6)) {
      hold = { probe: ph.object.userData.probe, at: new THREE.Vector3(ph.point.x, 0, ph.point.z) };
      startDrag();
      return;
    }
    const hit = ray.intersectObjects(partsG.children, false).find((x) => x.object.userData.pid !== undefined);
    if (hit && st.mode === 'move') {
      const p = B.S.parts.find((q) => q.id === hit.object.userData.pid);
      let end = p && p.type === 'wire' ? hit.object.userData.end : undefined;
      // kablonun gövdesine ama uca yakın basıldıysa yine o ucu tut
      if (p && p.type === 'wire' && !end && hit.point.y < 16) {
        const da = Math.hypot(hit.point.x - B.hx(p.a.c), hit.point.z - B.hy(p.a.r));
        const db = Math.hypot(hit.point.x - B.hx(p.b.c), hit.point.z - B.hy(p.b.r));
        if (Math.min(da, db) < 11) end = da < db ? 'a' : 'b';
      }
      hold = { pid: hit.object.userData.pid, end, x: e.clientX, y: e.clientY, at: hit.point.clone() };
      startDrag();
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const D = st.drag;
    if (!D) return;
    const v = boardPoint(e);
    if (!v) return;
    if (D.probe) {
      const onBoard = v.x > 6 && v.x < B.BW() - 6 && v.z > 4 && v.z < 344;
      const h = onBoard ? nearestHole(v.x, v.z) : null;
      if (h && D.to && h.r === D.to.r && h.c === D.to.c) return;
      D.to = h; D.at = h ? null : v.clone(); showDrag();
      return;
    }
    const h = nearestHole(v.x, v.z);
    if (D.fixRow) h.r = D.grab.r;
    if (h.r === D.to.r && h.c === D.to.c) return;
    D.to = h;
    const dr = h.r - D.grab.r, dc = h.c - D.grab.c;
    D.valid = !(dr || dc) || (D.end ? B.canMoveEnd(D.pid, D.end, h) : B.canMove(D.pid, dr, dc));
    showDrag();
  });
  const up = (e, drop) => {
    nPtr = Math.max(0, nPtr - 1);
    if (hold) { clearTimeout(hold.timer); hold = null; }
    if (st.drag) { endDrag(drop); down = null; return; }
    if (!down || !drop) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > 8 || dt > 500) return;
    rayAt(e);
    const hit = ray.intersectObjects(partsG.children, false).find((h) => h.object.userData.swId || h.object.userData.meter);
    if (hit && hit.object.userData.swId) B.toggle(hit.object.userData.swId);
    else if (hit) {
      const i = MODES.findIndex((x) => x[0] === B.S.meter.mode);
      const next = MODES[(i + 1) % MODES.length];
      B.meterMode(next[0]);
      B.toast('Multimetre: ' + next[1]);
    }
  };
  cv.addEventListener('pointerup', (e) => up(e, true));
  cv.addEventListener('pointercancel', (e) => up(e, false));
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);

  function loop(now) {
    st.raf = requestAnimationFrame(loop);
    if (st.dirty && !st.drag && now - st.last > 90) {
      st.dirty = false; st.last = now;
      const s = signature();
      if (s !== st.sig) { st.sig = s; rebuild(); }
    }
    if (st.tween) {
      const tw = st.tween, k = Math.min(1, (now - tw.t0) / 650), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cam.position.lerpVectors(tw.fromP, tw.toP, e);
      ctl.target.lerpVectors(tw.fromT, tw.toT, e);
      if (k >= 1) st.tween = null;
    }
    const t = now / 1000;
    for (const sp of st.smoke) {
      const ph = (t / 2.4 + sp.userData.ph) % 1;
      sp.position.copy(sp.userData.base).add(new THREE.Vector3(ph * 4, ph * 26, 0));
      const s = 6 + ph * 12; sp.scale.set(s, s, 1);
      sp.material.opacity = 0.7 * (1 - ph);
    }
    for (const r of st.danger) r.material.opacity = 0.3 + 0.6 * (0.5 + 0.5 * Math.sin(t * 7.8));
    animateFlow(t);
    ctl.update();
    renderer.render(scene, cam);
  }

  function show() {
    host.hidden = false;
    document.documentElement.classList.add('v3d-open');
    if (!(history.state && history.state.v3d)) history.pushState({ v3d: 1 }, '');
    st.open = true; st.dirty = true; st.sig = '';
    resize();
    if (B.cols() !== st.cols) { st.cols = B.cols(); buildBoard(); }
    // telefon dik tutulunca breadboard'un uzun kenarı ekrana dikey sığsın
    view(cam.aspect < 1 ? 'side' : 'front', false);
    if (!st.raf) st.raf = requestAnimationFrame(loop);
    host.querySelector('#v3dClose').focus({ preventScroll: true });
  }
  function hide() {
    st.open = false;
    host.hidden = true;
    document.documentElement.classList.remove('v3d-open');
    cancelAnimationFrame(st.raf); st.raf = 0;
    const b = document.getElementById('open3d'); if (b) b.focus({ preventScroll: true });
  }
  return { show, hide };
}
