/* Hoạt cảnh 3D Digital FnB: khách quét QR tại bàn gọi món → bếp, bar nhận phiếu → quầy đồ uống (size, đường, đá, topping, tem ly) → gọi số → soạn bài Facebook */
import * as THREE from 'three';
import { mat, box, cyl, sphere, at, person, phone, monitor, printer, room, camPath, Screen, Label, waves,
  seg, lin, on, pop, fillRR, text, fakeQR, check, drawPoster, drawComposer, drawPhonePost } from './core.js';

const O = '#c2410c', OD = '#9a3412', DARK = '#1f2937';
const CAPTION = ['Giờ vàng 14:00–16:00 mỗi ngày!', 'Trà sữa trân châu giảm 20%, thêm topping chỉ 5.000đ.', 'Ghé Quán Cây Bàng hoặc quét mã tại bàn để gọi món nhé!'];
export const DUR = 25;

export function build(o) {
  const scene = new THREE.Scene();
  room(scene, { shadows: o.shadows, floor: '#dcc8ab', wall: '#f6efe6', wallZ: -2.75 });

  /* quầy thu ngân */
  scene.add(at(box(2.2, 1.0, 0.75, '#7c4a2d', 0.04), 0.6, 0.5, -0.2));
  scene.add(at(box(2.3, 0.05, 0.82, '#f3ede4', 0.02), 0.6, 1.0, -0.2));
  scene.add(at(box(2.22, 0.1, 0.02, O, 0.01), 0.6, 0.78, 0.18));
  const mon = at(monitor(0.82, 0.5, 1152, 702), 0.42, 1.025, -0.28); scene.add(mon); const pos = mon.userData.screen;
  const stand = at(box(0.16, 0.02, 0.12, '#cbd5e1', 0.008), -0.25, 1.035, 0.0, 0.3); scene.add(stand);
  const oph = phone(360, 740); at(oph, -0.25, 1.19, -0.03, 0.3); oph.rotation.x = -0.22; scene.add(oph); const ops = oph.userData.screen;

  /* quầy bar phía sau, bếp, máy in */
  scene.add(at(box(3.6, 0.9, 0.6, '#5b3a26', 0.03), 0.9, 0.45, -2.05));
  scene.add(at(box(3.7, 0.05, 0.66, '#efe7db', 0.02), 0.9, 0.9, -2.05));
  const kt = document.createElement('canvas'); kt.width = 256; kt.height = 400; drawTicket(kt.getContext('2d'), 256, 400);
  const ktex = new THREE.CanvasTexture(kt); ktex.colorSpace = THREE.SRGBColorSpace;
  const kprn = at(printer(ktex, 0.15, 0.24), -0.25, 0.925, -1.95, 0.15); scene.add(kprn);
  const lbKit = new Label(0.08); lbKit.set('Phiếu bếp', '#ffffff', OD); lbKit.sprite.position.set(-0.25, 1.38, -1.9); scene.add(lbKit.sprite);
  /* máy tính bảng pha chế */
  const tab = new THREE.Group(); at(tab, 0.75, 0.925, -2.1, -0.1); scene.add(tab);
  tab.add(at(box(0.44, 0.3, 0.02, DARK, 0.012), 0, 0.26, 0)); tab.children[0].rotation.x = -0.25;
  const tabS = new Screen(0.41, 0.27, 600, 396); tabS.mesh.position.set(0, 0.262, 0.013); tabS.mesh.rotation.x = -0.25; tab.add(tabS.mesh);
  tab.add(at(box(0.06, 0.12, 0.05, '#475569', 0.01), 0, 0.06, -0.04));
  const lbBar = new Label(0.08); lbBar.set('Quầy bar nhận phiếu pha chế', '#ffffff', OD); lbBar.sprite.position.set(0.75, 1.42, -2.0); scene.add(lbBar.sprite);
  /* máy in tem dán ly + ly */
  const st = document.createElement('canvas'); st.width = 320; st.height = 220; drawSticker(st.getContext('2d'), 320, 220);
  const stex = new THREE.CanvasTexture(st); stex.colorSpace = THREE.SRGBColorSpace;
  const stex2 = stex.clone(); stex2.needsUpdate = true;
  const lprn = printer(stex, 0.11, 0.075, '#374151'); lprn.scale.setScalar(0.85); at(lprn, 1.45, 0.925, -1.92, -0.2); scene.add(lprn);
  const cup = makeCup(); at(cup, 1.85, 0.925, -1.85); scene.add(cup);
  for (let i = 0; i < 3; i++) { const c2 = makeCup(true); at(c2, 2.2 + i * 0.13, 0.925, -2.15); scene.add(c2); }
  const stick = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.06), new THREE.MeshBasicMaterial({ map: stex2, toneMapped: false, side: THREE.DoubleSide })); scene.add(stick);
  const lbCup = new Label(0.075); lbCup.set('#25 · L · 50% đường · Ít đá · Trân châu', '#ffffff', OD); lbCup.sprite.position.set(1.7, 1.34, -1.85); scene.add(lbCup.sprite);
  /* chai, hũ trang trí */
  [['#fbbf24', 2.6], ['#a3e635', 2.72], ['#f472b6', 2.84]].forEach(([c, x]) => scene.add(at(cyl(0.05, 0.05, 0.22, c), x, 1.035, -2.2)));
  scene.add(at(cyl(0.12, 0.1, 0.32, '#e5e7eb'), 0.2, 1.085, -2.15));

  /* màn hình gọi số treo tường */
  scene.add(at(box(1.2, 0.7, 0.05, '#111827', 0.02), 1.0, 2.05, -2.7));
  const tv = new Screen(1.14, 0.64, 1152, 648, 8); tv.mesh.position.set(1.0, 2.05, -2.67); scene.add(tv.mesh);
  const tvw = waves('#f59e0b'); tvw.position.set(1.72, 2.05, -2.6); tvw.rotation.y = 0.5; scene.add(tvw);
  const lbCall = new Label(0.11); lbCall.set('🔊 Mời số 25 nhận đồ', '#fff7ed', OD); lbCall.sprite.position.set(1.0, 1.55, -2.5); scene.add(lbCall.sprite);

  /* khu bàn ăn */
  const tbl = (x, z) => { const g = new THREE.Group(); g.add(at(cyl(0.48, 0.48, 0.04, '#e9dcc9', 40), 0, 0.75, 0)); g.add(at(cyl(0.05, 0.05, 0.73, '#374151', 12), 0, 0.37, 0)); g.add(at(cyl(0.25, 0.25, 0.03, '#374151', 24), 0, 0.015, 0)); at(g, x, 0, z); scene.add(g); return g; };
  const chair = (x, z, ry) => { const g = new THREE.Group(); g.add(at(box(0.4, 0.05, 0.4, '#8b5a3c', 0.015), 0, 0.45, 0)); g.add(at(box(0.4, 0.45, 0.04, '#8b5a3c', 0.015), 0, 0.7, 0.18)); [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]].forEach(([a, b]) => g.add(at(box(0.035, 0.45, 0.035, '#4b2e1e', 0.005), a, 0.22, b))); at(g, x, 0, z, ry); scene.add(g); };
  tbl(-1.9, -0.3); chair(-1.9, 0.38, 0); chair(-1.9, -0.98, Math.PI);
  tbl(-2.2, -1.95); chair(-2.2, -1.3, 0); chair(-1.55, -2.0, -Math.PI / 2);
  /* mã QR trên bàn */
  const qs = new THREE.Group(); at(qs, -2.05, 0.77, -0.5, 0.25); scene.add(qs);
  qs.add(at(box(0.13, 0.18, 0.02, '#ffffff', 0.008), 0, 0.09, 0)); qs.children[0].rotation.x = -0.2;
  const qsS = new Screen(0.11, 0.15, 220, 300); qsS.mesh.position.set(0, 0.092, 0.012); qsS.mesh.rotation.x = -0.2; qs.add(qsS.mesh);
  qsS.draw('q', (c, W, H) => { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = O; c.fillRect(0, 0, W, 50); text(c, 'BÀN 3', W / 2, 26, 26, '#fff', 800, 'center'); fakeQR(c, 30, 66, 160, 5); text(c, 'Quét để gọi món', W / 2, 272, 20, '#334155', 700, 'center'); });
  /* chậu cây */
  scene.add(at(cyl(0.16, 0.12, 0.3, '#b45309'), -2.9, 0.15, -2.4));
  const leaf = sphere(0.3, '#16a34a'); at(leaf, -2.9, 0.62, -2.4); leaf.scale.set(1, 1.3, 1); scene.add(leaf);
  /* đèn treo */
  [-1.9, 0.6].forEach((x) => { scene.add(at(cyl(0.004, 0.004, 0.8, '#111', 6), x, 2.85, -0.3)); const l = at(cyl(0.08, 0.2, 0.16, '#f59e0b'), x, 2.4, -0.3); scene.add(l); });

  /* khách ngồi gọi món */
  const cus = at(person('#0ea5e9', '#f2c9a0', '#1f1a17', true), -1.9, 0, 0.38, Math.PI); scene.add(cus);
  const arm = cus.userData.a1;
  const cph = phone(360, 740); scene.add(cph); const cps = cph.userData.screen;
  const dot = sphere(0.035, '#f59e0b', { emissive: '#f59e0b', emissiveIntensity: 1.2 }); scene.add(dot);
  const dA = new THREE.Vector3(), dB = new THREE.Vector3(0.42, 1.45, -0.26), tmp = new THREE.Vector3();
  const lbOrder = new Label(0.09); lbOrder.set('Khách tự gọi món, không cần chờ phục vụ', '#ffffff', OD); lbOrder.sprite.position.set(-1.9, 1.42, -0.35); scene.add(lbOrder.sprite);

  /* áp phích */
  const poster = document.createElement('canvas'); poster.width = poster.height = 512;
  drawPoster(poster.getContext('2d'), 512, { c1: '#3b2414', c2: '#7c2d12', badge: 'GIỜ VÀNG', shop: 'QUÁN CÂY BÀNG', title: 'Trà sữa trân châu', offer: 'Giảm 20%', foot: '14:00–16:00 mỗi ngày · Quét mã tại bàn', art: artTea });
  const ptex = new THREE.CanvasTexture(poster); ptex.colorSpace = THREE.SRGBColorSpace;
  const fly = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false, transparent: true })); scene.add(fly);
  const flyFrom = new THREE.Vector3(0.22, 1.63, -0.22), flyTo = new THREE.Vector3(-0.245, 1.19, -0.02);
  const lbFb = new Label(0.05); lbFb.set('Dán lên trang Facebook của quán', '#1877f2', '#ffffff'); lbFb.sprite.position.set(-0.25, 1.37, 0.0); scene.add(lbFb.sprite);

  const cam = camPath([
    [0, [-1.12, 1.52, 0.98], [-1.78, 0.95, -0.28]],
    [4.0, [-1.12, 1.52, 0.98], [-1.78, 0.95, -0.28]],
    [4.8, [0.5, 1.78, 1.45], [0.35, 1.38, -0.28]],
    [6.0, [0.5, 1.78, 1.45], [0.35, 1.38, -0.28]],
    [6.7, [0.3, 1.6, -0.55], [0.3, 1.05, -2.05]],
    [9.6, [0.3, 1.6, -0.55], [0.3, 1.05, -2.05]],
    [10.3, [0.42, 1.7, 0.92], [0.42, 1.56, -0.28]],
    [13.2, [0.42, 1.7, 0.92], [0.42, 1.56, -0.28]],
    [13.9, [1.55, 1.42, -0.9], [1.68, 1.0, -1.95]],
    [15.7, [1.55, 1.42, -0.9], [1.68, 1.0, -1.95]],
    [16.4, [0.85, 1.62, -0.4], [1.0, 1.85, -2.7]],
    [19.4, [0.85, 1.62, -0.4], [1.0, 1.85, -2.7]],
    [20.1, [0.42, 1.7, 0.92], [0.42, 1.56, -0.28]],
    [21.6, [0.42, 1.7, 0.92], [0.42, 1.56, -0.28]],
    [22.3, [-0.15, 1.45, 0.62], [-0.25, 1.22, -0.05]],
    [24.3, [-0.15, 1.45, 0.62], [-0.25, 1.22, -0.05]],
    [25, [-1.12, 1.52, 0.98], [-1.78, 0.95, -0.28]],
  ]);

  /* ovr: màn hình minh họa riêng cho từng bước hướng dẫn { pos: [khóa, hàm vẽ], phone: [khóa, hàm vẽ] } */
  function update(t, camera, px, py, ovr = {}) {
    cam(t, camera, 0.022, px, py);

    /* 1. khách quét QR tại bàn */
    const lift = seg(t, 0, 0.6) * (1 - seg(t, 4.6, 5.4));
    arm.rotation.x = -1.2 * lift;
    cph.position.set(-1.7, 0.86 + 0.2 * lift, 0.2 - 0.1 * lift); cph.rotation.set(-0.5, 0.5, 0, 'YXZ'); cph.visible = lift > 0.02;
    const k = t < 1.2 ? 'v' : t < 3.6 ? 'm' + (t > 1.7 ? 1 : 0) + (t > 2.4 ? 1 : 0) + (t > 3.1 ? 1 : 0) : 'ok';
    cps.draw(k, (c, W, H) => drawMenu(c, W, H, k));
    lbOrder.show(seg(t, 3.6, 3.9) * (1 - seg(t, 4.6, 4.9)));
    dA.copy(cph.position);
    const f = lin(t, 3.8, 4.6); dot.visible = on(t, 3.8, 4.6);
    dot.position.lerpVectors(dA, dB, seg(t, 3.8, 4.6)); dot.position.y += Math.sin(Math.PI * f) * 0.6;

    /* màn hình thu ngân */
    if (ovr.pos) pos.draw(ovr.pos[0], ovr.pos[1]);
    else if (t < 9.8) { const s = t < 4.5 ? 'map' : t < 5.2 ? 'bell' : 'sent'; pos.draw(s + (t > 0.5), (c, W, H) => drawTables(c, W, H, s, t > 0.5)); }
    else if (t < 19.8) { const s = t < 10.6 ? 0 : t < 11.2 ? 1 : t < 11.8 ? 2 : t < 12.4 ? 3 : t < 12.9 ? 4 : t < 13.3 ? 5 : 6; pos.draw('drink' + s, (c, W, H) => drawDrink(c, W, H, s)); }
    else { const kk = Math.max(0, Math.floor((t - 20.2) * 10) / 10); pos.draw('fb' + Math.min(kk, 3.2).toFixed(1), (c, W, H) => { drawBg(c, W, H, 'Quầy order'); drawComposer(c, W, H, { sub: 'Khuyến mãi tự động: Giờ vàng · nội dung và ảnh đã soạn sẵn', caption: CAPTION }, poster, kk); }); }

    /* 2. bếp và bar nhận phiếu */
    kprn.tick(lin(t, 6.8, 7.8) * (1 - lin(t, 24.6, 24.9)) * (t > 6 ? 1 : 0));
    lbKit.show(seg(t, 7.0, 7.3) * (1 - seg(t, 9.6, 9.9)));
    const tb = t < 7.9 ? 'idle' : t < 14 ? 'new' : t < 15.7 ? 'make' : 'done';
    tabS.draw(tb, (c, W, H) => drawBar(c, W, H, tb));
    lbBar.show(seg(t, 8.0, 8.3) * (1 - seg(t, 9.6, 9.9)));

    /* 3. tem ly, pha chế */
    const lp = lin(t, 14.0, 14.7) * (1 - lin(t, 14.85, 14.9));
    lprn.tick(lp);
    const sm = seg(t, 14.85, 15.4), sv = on(t, 14.85, 24.6);
    stick.visible = sv;
    tmp.set(1.45 + (1.85 - 1.45) * sm, 1.02 + Math.sin(Math.PI * sm) * 0.12 - 0.02 * sm, -1.86 + 0.056 * sm);
    stick.position.copy(tmp); stick.rotation.set(-0.6 * (1 - sm), 0, 0);
    cup.userData.fill(seg(t, 13.9, 15.2) * (1 - seg(t, 24.6, 24.9)));
    cup.position.x = 1.85 - 0.5 * seg(t, 17.8, 18.6) * (1 - seg(t, 24.5, 24.9));
    stick.position.x += cup.position.x - 1.85;
    lbCup.show(seg(t, 15.2, 15.5) * (1 - seg(t, 16.0, 16.3)));

    /* 4. gọi số */
    const call = t >= 16.5;
    tv.draw('tv' + call + (call ? Math.floor(t * 2.5) % 2 : ''), (c, W, H) => drawCall(c, W, H, call, Math.floor(t * 2.5) % 2));
    tvw.tick(t, on(t, 16.6, 19.2));
    lbCall.show(seg(t, 16.7, 17.0) * (1 - seg(t, 19.2, 19.5)));

    /* 5. soạn bài Facebook */
    const ff = lin(t, 21.4, 22.2);
    fly.visible = on(t, 21.3, 22.25);
    tmp.lerpVectors(flyFrom, flyTo, seg(t, 21.4, 22.2)); tmp.z += Math.sin(Math.PI * ff) * 0.3; tmp.y += Math.sin(Math.PI * ff) * 0.1;
    fly.position.copy(tmp); fly.rotation.set(-0.22 * ff, 0.3 * ff, 0); fly.scale.setScalar((1 - ff * 0.58) * Math.max(0.01, pop(t, 21.3, 0.25)));
    fly.material.opacity = 1 - lin(t, 22.05, 22.25);
    const pp = lin(t, 22.2, 24.2);
    if (ovr.phone) ops.draw(ovr.phone[0], ovr.phone[1]);
    else if (t >= 22.2 && t < 24.7) ops.draw('p' + Math.floor(pp * 10), (c, W, H) => drawPhonePost(c, W, H, { avatar: O, shop: 'Quán Cây Bàng', caption: CAPTION }, poster, pp));
    else ops.draw('lock' + (t > 4.5 && t < 9.8), (c, W, H) => drawLock(c, W, H, t > 4.5 && t < 9.8));
    lbFb.show(seg(t, 22.5, 22.8) * (1 - seg(t, 24.3, 24.6)));
  }
  return { scene, update, dur: DUR, pos, ops };
}

/* ---------- đồ vật ---------- */
function makeCup(empty) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.037, 0.17, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  shell.position.y = 0.085; g.add(shell);
  const base = cyl(0.037, 0.037, 0.004, '#e5e7eb'); base.position.y = 0.002; g.add(base);
  if (!empty) {
    const lg = new THREE.CylinderGeometry(0.045, 0.036, 0.16, 24); lg.translate(0, 0.08, 0);
    const liq = new THREE.Mesh(lg, mat('#c8a27a', { roughness: 0.5 })); liq.position.y = 0.004; g.add(liq);
    const pearls = new THREE.Group();
    for (let i = 0; i < 9; i++) { const p = sphere(0.009, '#2a1a12'); const a = i * 2.4; p.position.set(Math.cos(a) * 0.022, 0.012 + (i % 3) * 0.01, Math.sin(a) * 0.022); pearls.add(p); }
    g.add(pearls);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.049, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, roughness: 0.1 }));
    lid.position.y = 0.17; lid.scale.y = 0.45; g.add(lid);
    const straw = cyl(0.006, 0.006, 0.26, '#ef4444', 8); straw.position.set(0.01, 0.2, 0); straw.rotation.z = 0.12; g.add(straw);
    g.userData.fill = (p) => { liq.scale.y = Math.max(0.001, p); liq.visible = p > 0.01; pearls.visible = p > 0.05; lid.visible = straw.visible = p > 0.95; };
  }
  return g;
}

/* ---------- các màn hình ---------- */
export function drawBg(c, W, H, title) {
  c.fillStyle = '#faf7f2'; c.fillRect(0, 0, W, H);
  c.fillStyle = DARK; c.fillRect(0, 0, W, 74);
  text(c, 'Digital FnB', 28, 38, 28, '#fff', 800); text(c, title, 200, 38, 22, 'rgba(255,255,255,.8)', 600);
  text(c, 'Quán Cây Bàng', W - 28, 38, 21, '#fdba74', 700, 'right');
}
function drawTables(c, W, H, s, busy) {
  drawBg(c, W, H, 'Sơ đồ bàn · Tầng 1');
  const cols = 4, gw = (W - 80) / cols;
  for (let i = 0; i < 8; i++) {
    const x = 32 + (i % cols) * gw, y = 100 + Math.floor(i / cols) * 190, n = i + 1;
    const hot = n === 3 && busy, used = n === 6 || n === 7;
    fillRR(c, x, y, gw - 20, 170, 18, hot ? '#fed7aa' : used ? '#e0f2fe' : '#fff', hot ? O : '#e5e7eb');
    text(c, 'Bàn ' + n, x + (gw - 20) / 2, y + 66, 32, hot ? OD : '#334155', 800, 'center');
    text(c, hot ? 'Đang phục vụ' : used ? 'Có khách' : 'Trống', x + (gw - 20) / 2, y + 112, 20, hot ? OD : '#64748b', 600, 'center');
  }
  if (s === 'map') return;
  c.fillStyle = 'rgba(15,23,42,.35)'; c.fillRect(0, 0, W, H);
  fillRR(c, W * 0.2, 120, W * 0.6, H - 200, 22, '#fff');
  if (s === 'bell') {
    text(c, '🔔 Bàn 3 gọi món', W / 2, 180, 34, '#0f172a', 800, 'center');
    text(c, 'Phở bò x1 · 45.000', W / 2, 250, 25, '#334155', 600, 'center');
    text(c, 'Trà sữa trân châu L x1 · 58.000', W / 2, 296, 25, '#334155', 600, 'center');
    fillRR(c, W * 0.32, H - 190, W * 0.36, 70, 16, O); text(c, 'Xác nhận', W / 2, H - 155, 28, '#fff', 800, 'center');
  } else {
    c.fillStyle = '#e7f7ee'; c.beginPath(); c.arc(W / 2, 250, 70, 0, 7); c.fill(); check(c, W / 2, 250, 80, '#12a150');
    text(c, 'Đã gửi phiếu', W / 2, 370, 32, '#0f172a', 800, 'center');
    text(c, 'Bếp: Phở bò · Bar: Trà sữa', W / 2, 420, 24, '#64748b', 600, 'center');
  }
}
function drawDrink(c, W, H, s) {
  drawBg(c, W, H, 'Quầy order · Khách mang đi');
  fillRR(c, 24, 96, W - 48, H - 120, 18, '#fff');
  text(c, 'Trà sữa trân châu', 54, 140, 32, '#0f172a', 800);
  text(c, 'Số thứ tự #25', W - 54, 140, 26, O, 800, 'right');
  const rows = [['Size', ['S', 'M', 'L +10.000'], 2, 1], ['Đường', ['0%', '30%', '50%', '70%', '100%'], 2, 2], ['Đá', ['Không đá', 'Ít đá', 'Bình thường'], 1, 3], ['Topping', ['Trân châu đen', 'Pudding', 'Thạch'], [0, 1], 4]];
  rows.forEach(([lb, opts, pick, at], r) => {
    const y = 196 + r * 90;
    text(c, lb, 54, y + 28, 23, '#64748b', 700);
    let x = 190;
    opts.forEach((op, i) => {
      c.font = '700 22px system-ui'; const w = c.measureText(op).width + 40;
      const chosen = Array.isArray(pick) ? (pick.indexOf(i) >= 0 && s >= at + i) : (i === pick && s >= at);
      fillRR(c, x, y, w, 56, 14, chosen ? O : '#f3ede4'); text(c, op, x + w / 2, y + 28, 22, chosen ? '#fff' : '#4b2e1e', 700, 'center');
      x += w + 14;
    });
  });
  const by = H - 110;
  fillRR(c, W - 360, by, 306, 66, 16, s >= 6 ? OD : O); text(c, s >= 6 ? '✓ Đã in tem ly' : 'Thêm · 58.000đ', W - 207, by + 33, 25, '#fff', 800, 'center');
  text(c, 'Tem ly in ra máy in tem tại quầy bar', 54, by + 33, 21, '#64748b', 600);
}
function drawBar(c, W, H, s) {
  c.fillStyle = '#111827'; c.fillRect(0, 0, W, H);
  text(c, 'Pha chế', 24, 34, 24, '#fdba74', 800); text(c, 'Digital FnB', W - 24, 34, 18, '#9ca3af', 600, 'right');
  if (s === 'idle') { text(c, 'Chưa có phiếu mới', W / 2, H / 2 + 10, 24, '#9ca3af', 600, 'center'); return; }
  const card = (y, a, b, hi) => { fillRR(c, 18, y, W - 36, 120, 14, hi ? '#fff7ed' : '#1f2937'); text(c, a, 36, y + 38, 24, hi ? OD : '#fff', 800); text(c, b, 36, y + 82, 19, hi ? '#7c2d12' : '#d1d5db', 600, 'left', W - 80); };
  card(64, s === 'new' ? '🔔 Bàn 3 · Trà sữa trân châu' : '#25 · Trà sữa trân châu', 'L · 50% đường · Ít đá · Trân châu, Pudding', true);
  card(200, '#26 · Cà phê sữa đá', 'M · 70% đường', false);
  if (s === 'done') { fillRR(c, W - 210, 320, 190, 56, 12, '#12a150'); text(c, 'Xong · Gọi số', W - 115, 348, 20, '#fff', 800, 'center'); }
}
function drawCall(c, W, H, call, blink) {
  c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#1f2937'; c.fillRect(0, 0, W, 90); text(c, 'Quán Cây Bàng · Gọi số', W / 2, 46, 34, '#fdba74', 800, 'center');
  text(c, 'ĐANG PHA', W * 0.25, 150, 34, '#9ca3af', 800, 'center');
  ['26', '27', call ? '28' : '25'].forEach((n, i) => { fillRR(c, W * 0.25 - 180 + i * 125, 210, 110, 90, 14, '#1f2937'); text(c, n, W * 0.25 - 125 + i * 125, 256, 48, '#fff', 800, 'center'); });
  c.fillStyle = '#334155'; c.fillRect(W / 2 - 2, 120, 4, H - 160);
  text(c, 'MỜI NHẬN', W * 0.75, 150, 34, '#fbbf24', 800, 'center');
  if (call) {
    fillRR(c, W * 0.75 - 170, 200, 340, 280, 28, blink ? '#f59e0b' : '#b45309');
    text(c, '25', W * 0.75, 340, 170, '#fff', 900, 'center');
    text(c, 'Trà sữa trân châu · L', W * 0.75, 540, 30, '#e5e7eb', 700, 'center');
  } else text(c, '24', W * 0.75, 340, 120, '#475569', 900, 'center');
}
function drawMenu(c, W, H, k) {
  if (k === 'v') {
    c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H); text(c, 'Quét mã QR', W / 2, 70, 26, '#fff', 700, 'center');
    c.strokeStyle = '#38bdf8'; c.lineWidth = 8; c.strokeRect(70, 240, 220, 220); fakeQR(c, 100, 270, 160, 5);
    text(c, 'Bàn 3 · Quán Cây Bàng', W / 2, 540, 22, '#cbd5e1', 600, 'center'); return;
  }
  c.fillStyle = '#faf7f2'; c.fillRect(0, 0, W, H);
  c.fillStyle = O; c.fillRect(0, 0, W, 96); text(c, 'Quán Cây Bàng', 24, 40, 24, '#fff', 800); text(c, 'Bàn 3 · Gọi món', 24, 72, 18, '#ffedd5', 600);
  if (k === 'ok') {
    c.fillStyle = '#e7f7ee'; c.beginPath(); c.arc(W / 2, 300, 80, 0, 7); c.fill(); check(c, W / 2, 300, 90, '#12a150');
    text(c, 'Quán đã nhận món', W / 2, 430, 28, '#0f172a', 800, 'center'); text(c, 'Món sẽ được mang ra bàn', W / 2, 474, 20, '#64748b', 600, 'center'); return;
  }
  const items = [['Phở bò', '45.000', 'còn 8 phần'], ['Trà sữa trân châu', '48.000', 'Size, đường, đá'], ['Cơm rang', 'Hết', 'Hết món']];
  items.forEach((it, i) => {
    const y = 120 + i * 130; const added = (i === 0 && k[1] === '1') || (i === 1 && k[2] === '1');
    fillRR(c, 16, y, W - 32, 114, 16, '#fff', added ? O : '#eadfce');
    text(c, it[0], 34, y + 36, 23, i === 2 ? '#9ca3af' : '#0f172a', 800); text(c, it[2], 34, y + 76, 17, i === 2 ? '#dc2626' : '#64748b', 600);
    if (i < 2) { fillRR(c, W - 106, y + 34, 74, 46, 12, added ? '#12a150' : O); text(c, added ? '✓' : '+', W - 69, y + 57, 26, '#fff', 800, 'center'); }
  });
  const press = k[3] === '1';
  fillRR(c, 16, H - 110, W - 32, 80, 18, press ? OD : O);
  text(c, 'Gửi gọi món · 2 món', W / 2, H - 70, 24, '#fff', 800, 'center');
}
function drawLock(c, W, H, note) {
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3b2414'); g.addColorStop(1, '#111827'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  text(c, '14:05', W / 2, 150, 72, '#fff', 300, 'center'); text(c, 'Thứ Năm, 1 tháng 1', W / 2, 210, 22, '#d6d3d1', 500, 'center');
  if (note) { fillRR(c, 20, 280, W - 40, 110, 20, 'rgba(255,255,255,.92)'); fillRR(c, 38, 300, 40, 40, 10, O); text(c, 'Digital FnB', 92, 320, 19, '#0f172a', 800); text(c, 'Bàn 3 gọi món · 2 món', 38, 362, 20, '#334155', 600, 'left', W - 80); }
}
function drawTicket(c, W, H) {
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  text(c, 'PHIẾU BẾP', W / 2, 40, 28, '#111', 900, 'center'); text(c, 'Bàn 3 · 14:05', W / 2, 80, 20, '#333', 700, 'center');
  c.fillStyle = '#bbb'; c.fillRect(20, 104, W - 40, 2);
  text(c, 'Phở bò', 20, 150, 26, '#111', 800); text(c, 'x1', W - 20, 150, 26, '#111', 900, 'right');
  text(c, 'Ghi chú: ít hành', 20, 200, 18, '#444', 600);
  c.fillRect(20, 240, W - 40, 2); text(c, 'Thu ngân: Lan', W / 2, 280, 18, '#333', 600, 'center');
}
function drawSticker(c, W, H) {
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  text(c, '#25 MANG ĐI', 14, 30, 26, '#111', 900); text(c, '14:32', W - 14, 30, 22, '#111', 800, 'right');
  text(c, 'Trà sữa trân châu', 14, 76, 25, '#111', 800);
  text(c, 'L · 50% đường · Ít đá', 14, 116, 21, '#222', 700);
  text(c, '+ Trân châu đen, Pudding', 14, 152, 19, '#333', 600);
  text(c, '1/1', 14, 192, 18, '#333', 700); text(c, '58.000đ', W - 14, 192, 20, '#111', 800, 'right');
}
function artTea(c, x, y, s) {
  const cupAt = (cx, sc) => {
    const w1 = 90 * s * sc, w2 = 70 * s * sc, h = 160 * s * sc, top = y - h / 2 + 10 * s;
    c.fillStyle = '#c8a27a'; c.beginPath(); c.moveTo(cx - w1 / 2, top); c.lineTo(cx + w1 / 2, top); c.lineTo(cx + w2 / 2, top + h); c.lineTo(cx - w2 / 2, top + h); c.closePath(); c.fill();
    c.fillStyle = '#2a1a12'; for (let i = 0; i < 10; i++) { c.beginPath(); c.arc(cx - w2 / 2 + 10 * s * sc + (i % 5) * 12 * s * sc, top + h - 14 * s * sc - Math.floor(i / 5) * 12 * s * sc, 5.5 * s * sc, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.ellipse(cx, top, w1 / 2 + 4 * s, 16 * s * sc, 0, Math.PI, 0); c.fill();
    c.fillStyle = '#ef4444'; c.fillRect(cx + 8 * s * sc, top - 60 * s * sc, 9 * s * sc, 70 * s * sc);
  };
  cupAt(x - 80 * s, 0.85); cupAt(x + 80 * s, 0.85); cupAt(x, 1.05);
}
