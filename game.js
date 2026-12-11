// ================================================================
//  ARENA SURVIVOR — PewPlay
//  @bg #0a0a0f
//  @accent #7c5cfc
//  Sopravvivi alle orde: il tuo eroe spara da solo al nemico più
//  vicino, tu pensi a muoverti. Raccogli gemme, sali di livello e
//  scegli un potenziamento ogni volta.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  // Palette del campo: arena di pietra di notte, forme piene e semplici
  const C = {
    ground: '#18232a', tile: '#1f2d35', rock: '#2c3d46', tuft: '#2b5546', pebble: '#3a4d57',
    slime: '#8fd65a', bat: '#b58cf0', brute: '#f0754f', horn: '#f6e7c8',
    robe: '#f3e6cc', hood: '#ff8a3d', skin: '#f5cfae', staff: '#9a6a3a',
    bolt: '#ffc94a', orb: '#5fd6ff', gem: '#5fd6ff', gemBig: '#ff7ac8', heart: '#ff5a6a', xp: '#5fd6ff',
  };
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const inRect = (p, q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h;
  function disc(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill(); }
  function shadow(ctx, x, y, rx, ry) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }

  const GAME_ID = 'arena-survivor';
  const UPS = [
    { id: 'dmg', name: 'Sharper bolts', desc: '+30% damage' },
    { id: 'rate', name: 'Quick hands', desc: 'Shoot 20% faster' },
    { id: 'multi', name: 'Split shot', desc: '+1 bolt per shot' },
    { id: 'speed', name: 'Light boots', desc: 'Move 12% faster' },
    { id: 'orb', name: 'Guardian orb', desc: 'An orb circles you and hits foes' },
    { id: 'pierce', name: 'Piercing bolts', desc: 'Bolts pass through one more enemy' },
    { id: 'heal', name: 'Second wind', desc: 'Heal fully, +1 max heart' },
    { id: 'magnet', name: 'Gem magnet', desc: 'Pick up gems from further away' },
  ];

  let hero, enemies, bolts, gems, time, kills, spawnT, level, xp, need, over, choosing, orbs, best, cam, props;
  let geo = {};

  function prep() {
    hero = { x: 0, y: 0, hp: 5, max: 5, speed: 150, dmg: 10, rate: 0.55, cd: 0, multi: 1, pierce: 0, magnet: 60, inv: 0, face: 1, step: 0 };
    enemies = []; bolts = []; gems = []; orbs = 0; time = 0; kills = 0; spawnT = 0; level = 1; xp = 0; need = 5; over = false; choosing = null;
    cam = { x: 0, y: 0 }; best = store.get('best', 0);
    const r = rng(4); props = Array.from({ length: 80 }, () => ({ x: (r() - 0.5) * 3000, y: (r() - 0.5) * 3000, k: Math.floor(r() * 3), s: 0.7 + r() * 0.6 }));
  }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }

  function spawn() {
    const t = time / 60;
    const kind = Math.random() < Math.min(0.35, t * 0.08) ? 'bat' : Math.random() < Math.min(0.25, t * 0.05) ? 'brute' : 'slime';
    const a = Math.random() * Math.PI * 2, d = Math.max(geo.W, geo.H) / geo.s * 0.62;
    const hpMul = 1 + t * 0.35;
    const base = { slime: { hp: 18, sp: 52, r: 14, dmg: 1, col: C.slime }, bat: { hp: 10, sp: 95, r: 11, dmg: 1, col: C.bat }, brute: { hp: 70, sp: 38, r: 22, dmg: 2, col: C.brute } }[kind];
    enemies.push({ kind, x: hero.x + Math.cos(a) * d, y: hero.y + Math.sin(a) * d, hp: base.hp * hpMul, max: base.hp * hpMul, sp: base.sp * (1 + t * 0.05), r: base.r, dmg: base.dmg, col: base.col, hit: 0, ph: Math.random() * 6 });
  }

  function update(dt) {
    if (!hero || over || choosing) return;
    dt = Math.min(dt, 1 / 30);
    time += dt;
    // movimento
    let mx = 0, my = 0;
    if (PP.keys.ArrowLeft || PP.keys.KeyA) mx--; if (PP.keys.ArrowRight || PP.keys.KeyD) mx++;
    if (PP.keys.ArrowUp || PP.keys.KeyW) my--; if (PP.keys.ArrowDown || PP.keys.KeyS) my++;
    if (stick.on) { const m = Math.hypot(stick.dx, stick.dy); if (m > 6) { mx = stick.dx / Math.max(m, 40); my = stick.dy / Math.max(m, 40); } }
    if (auto) { const near = enemies.reduce((b, e) => (!b || Math.hypot(e.x - hero.x, e.y - hero.y) < Math.hypot(b.x - hero.x, b.y - hero.y) ? e : b), null); if (near) { mx = hero.x - near.x; my = hero.y - near.y; } mx += Math.sin(time * 0.7); my += Math.cos(time * 0.5); }
    const m = Math.hypot(mx, my);
    if (m > 0) { hero.x += mx / Math.max(1, m) * hero.speed * dt; hero.y += my / Math.max(1, m) * hero.speed * dt; if (mx) hero.face = Math.sign(mx); hero.step += dt * 10; }
    cam.x = lerp(cam.x, hero.x, Math.min(1, dt * 6)); cam.y = lerp(cam.y, hero.y, Math.min(1, dt * 6));
    hero.inv = Math.max(0, hero.inv - dt);
    // ondate
    spawnT -= dt;
    if (spawnT <= 0) { const n = 1 + Math.floor(time / 40); for (let k = 0; k < n; k++) spawn(); spawnT = Math.max(0.25, 1.3 - time / 120); }
    // tiro automatico verso il più vicino
    hero.cd -= dt;
    if (hero.cd <= 0 && enemies.length) {
      const near = enemies.reduce((b, e) => (Math.hypot(e.x - hero.x, e.y - hero.y) < Math.hypot(b.x - hero.x, b.y - hero.y) ? e : b));
      const a = Math.atan2(near.y - hero.y, near.x - hero.x);
      for (let k = 0; k < hero.multi; k++) { const aa = a + (k - (hero.multi - 1) / 2) * 0.16; bolts.push({ x: hero.x, y: hero.y - 8, vx: Math.cos(aa) * 460, vy: Math.sin(aa) * 460, life: 0.9, pierce: hero.pierce, hit: new Set() }); }
      hero.cd = hero.rate;
      sfx.tone(820, 0.03, 'triangle', 0.03, 1100);
    }
    for (const b of bolts) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const e of enemies) if (!b.hit.has(e) && e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4) { hurt(e, hero.dmg); b.hit.add(e); if (b.pierce-- <= 0) { b.life = 0; break; } }
    }
    bolts = bolts.filter(b => b.life > 0);
    // orbite
    for (let k = 0; k < orbs; k++) {
      const a = time * 3 + k * Math.PI * 2 / orbs, ox = hero.x + Math.cos(a) * 62, oy = hero.y + Math.sin(a) * 62;
      for (const e of enemies) if (e.hp > 0 && Math.hypot(e.x - ox, e.y - oy) < e.r + 10 && (e.orbT || 0) <= 0) { hurt(e, hero.dmg * 0.8); e.orbT = 0.4; }
    }
    // nemici
    for (const e of enemies) {
      e.orbT = (e.orbT || 0) - dt; e.hit = Math.max(0, e.hit - dt);
      const a = Math.atan2(hero.y - e.y, hero.x - e.x), wob = e.kind === 'bat' ? Math.sin(time * 6 + e.ph) * 0.6 : 0;
      e.x += Math.cos(a + wob) * e.sp * dt; e.y += Math.sin(a + wob) * e.sp * dt;
      if (!auto && Math.hypot(e.x - hero.x, e.y - hero.y) < e.r + 12 && hero.inv <= 0) {
        hero.hp -= e.dmg; hero.inv = 1; PP.shake = 8; sfx.tone(160, 0.2, 'sawtooth', 0.07, 90);
        if (hero.hp <= 0) return end();
      }
    }
    // separazione leggera tra nemici
    for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < Math.min(enemies.length, i + 12); j++) { const a = enemies[i], b = enemies[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r; if (d > 0 && d < min) { const p = (min - d) / 2 / d; a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p; } }
    enemies = enemies.filter(e => e.hp > 0 && Math.hypot(e.x - hero.x, e.y - hero.y) < 2000);
    // gemme
    for (const g of gems) {
      const d = Math.hypot(g.x - hero.x, g.y - hero.y);
      if (d < hero.magnet) { g.x = lerp(g.x, hero.x, Math.min(1, dt * 10)); g.y = lerp(g.y, hero.y, Math.min(1, dt * 10)); }
      if (d < 16) { g.got = true; xp += g.v; sfx.tone(1200 + Math.random() * 200, 0.03, 'sine', 0.04); }
    }
    gems = gems.filter(g => !g.got);
    if (xp >= need) { levelUp(); if (auto) pick(choosing[0]); }
  }
  function hurt(e, d) {
    e.hp -= d; e.hit = 0.1;
    if (e.hp <= 0) { kills++; gems.push({ x: e.x, y: e.y, v: e.kind === 'brute' ? 4 : 1 }); PP.burst(sxw(e.x), syw(e.y), [e.col, C.horn], 10, 160, 3, 0.4, 0); sfx.noise(0.06, 0.05, 2200); }
  }
  function levelUp() {
    xp -= need; level++; need = Math.round(need * 1.35 + 3);
    const pool = PP.shuffle(UPS.filter(u => !(u.id === 'orb' && orbs >= 4)));
    choosing = pool.slice(0, 3); focusIdx = 0; releaseInput();
    sfx.tone(660, 0.1, 'triangle', 0.08); setTimeout(() => sfx.tone(990, 0.15, 'triangle', 0.08), 120);
  }
  function pick(u) {
    if (u.id === 'dmg') hero.dmg *= 1.3; if (u.id === 'rate') hero.rate *= 0.8; if (u.id === 'multi') hero.multi++;
    if (u.id === 'speed') hero.speed *= 1.12; if (u.id === 'orb') orbs++; if (u.id === 'pierce') hero.pierce++;
    if (u.id === 'heal') { hero.max++; hero.hp = hero.max; } if (u.id === 'magnet') hero.magnet *= 1.5;
    choosing = null; sfx.tone(880, 0.08, 'sine', 0.07);
  }
  function end() {
    over = true;
    const sc = Math.floor(time), rec = sc > best; if (rec) store.set('best', sc);
    sfx.lose();
    PP.game.overDelay = 700;
    PP.result({ title: 'You were overrun', score: fmt(time), label: 'survived', record: rec && best > 0, stats: [{ label: 'Kills', value: kills }, { label: 'Level', value: level }, { label: 'Best', value: fmt(Math.max(best, sc)) }] });
  }
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ── DISEGNO ─────────────────────────────────────
  function layout() { const W = PP.W, H = PP.H, s = Math.max(0.8, Math.min(W, H) / 470); geo = { W, H, s }; }
  const sxw = x => geo.W / 2 + (x - cam.x) * geo.s, syw = y => geo.H / 2 + (y - cam.y) * geo.s;
  function creature(ctx, e) {
    const x = sxw(e.x), y = syw(e.y), r = e.r * geo.s, col = e.hit > 0 ? '#ffffff' : e.col;
    shadow(ctx, x, y + r * 0.85, r * 0.9, r * 0.3);
    if (e.kind === 'bat') {
      const f = Math.sin(time * 18 + e.ph) * r * 0.5;
      ctx.fillStyle = col;
      for (const d of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(x, y - r * 0.2);
        ctx.lineTo(x + d * r * 1.9, y - r * 0.6 - f);
        ctx.lineTo(x + d * r * 1.4, y + r * 0.1);
        ctx.lineTo(x + d * r * 0.9, y - r * 0.05);
        ctx.lineTo(x + d * r * 0.6, y + r * 0.45);
        ctx.closePath(); ctx.fill();
      }
      disc(ctx, x, y, r * 0.75, col);
    } else if (e.kind === 'slime') {
      const sq = 1 + Math.sin(time * 8 + e.ph) * 0.1;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.25, r * sq, r * 0.85 / sq, 0, Math.PI, 0); ctx.lineTo(x + r * sq, y + r * 0.55); ctx.lineTo(x - r * sq, y + r * 0.55); ctx.closePath(); ctx.fill();
    } else {
      // bruto: blocco squadrato con due corna
      ctx.fillStyle = C.horn;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + d * r * 0.35, y - r * 0.7); ctx.lineTo(x + d * r * 0.85, y - r * 1.35); ctx.lineTo(x + d * r * 0.75, y - r * 0.55); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x - r, y - r * 0.8, r * 2, r * 1.7, r * 0.45); ctx.fill();
    }
    // occhi rivolti all'eroe
    const a = Math.atan2(hero.y - e.y, hero.x - e.x), ex = Math.cos(a) * r * 0.12, ey = Math.sin(a) * r * 0.12;
    const eyY = e.kind === 'slime' ? y + r * 0.05 : y - r * 0.1;
    disc(ctx, x - r * 0.3 + ex, eyY + ey, r * 0.2, '#ffffff'); disc(ctx, x + r * 0.3 + ex, eyY + ey, r * 0.2, '#ffffff');
    disc(ctx, x - r * 0.3 + ex * 1.8, eyY + ey * 1.8, r * 0.1, '#14141d'); disc(ctx, x + r * 0.3 + ex * 1.8, eyY + ey * 1.8, r * 0.1, '#14141d');
    if (e.hp < e.max && e.kind === 'brute') { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - r, y - r * 1.6, r * 2, 4); ctx.fillStyle = C.heart; ctx.fillRect(x - r, y - r * 1.6, r * 2 * e.hp / e.max, 4); }
  }
  function heroSprite(ctx, x, y, s) {
    const bob = Math.sin(hero.step) * 1.5 * s;
    shadow(ctx, x, y + 14 * s, 12 * s, 4 * s);
    ctx.save(); ctx.translate(x, y + bob); ctx.scale(hero.face * s, s);
    // tunica a campana
    ctx.fillStyle = C.robe; ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(6, -4); ctx.lineTo(11, 14); ctx.lineTo(-11, 14); ctx.closePath(); ctx.fill();
    // cappuccio arancio con viso
    disc(ctx, 0, -9, 9, C.hood);
    disc(ctx, 2.5, -8, 5.5, C.skin);
    disc(ctx, 4.5, -8.5, 1.3, '#14141d');
    // bastone con punta
    ctx.strokeStyle = C.staff; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(9, 10); ctx.lineTo(14, -10); ctx.stroke();
    disc(ctx, 14.3, -12, 3.6, C.bolt);
    ctx.restore();
  }
  function gemShape(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); }
  function ground(ctx, W, H) {
    ctx.fillStyle = C.ground; ctx.fillRect(0, 0, W, H);
    // lastre di pietra: righe sottili che scorrono con la camera
    const T = 120, x0 = Math.floor((cam.x - W / 2 / geo.s) / T) * T, y0 = Math.floor((cam.y - H / 2 / geo.s) / T) * T;
    ctx.fillStyle = C.tile;
    for (let wx = x0; sxw(wx) < W; wx += T) ctx.fillRect(Math.round(sxw(wx)), 0, 1, H);
    for (let wy = y0; syw(wy) < H; wy += T) ctx.fillRect(0, Math.round(syw(wy)), W, 1);
    for (const p of props) {
      const x = sxw(p.x), y = syw(p.y); if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      const s = p.s * geo.s;
      if (p.k === 0) { ctx.fillStyle = C.rock; ctx.beginPath(); ctx.ellipse(x, y, 16 * s, 11 * s, 0, 0, Math.PI * 2); ctx.fill(); }
      if (p.k === 1) { ctx.fillStyle = C.tuft; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x + (k - 1) * 6 * s - 3 * s, y); ctx.lineTo(x + (k - 1) * 8 * s, y - (8 + (k % 2) * 5) * s); ctx.lineTo(x + (k - 1) * 6 * s + 3 * s, y); ctx.closePath(); ctx.fill(); } }
      if (p.k === 2) { for (let k = 0; k < 3; k++) disc(ctx, x + k * 7 * s, y + (k % 2) * 4 * s, 2.4 * s, C.pebble); }
    }
  }
  function draw(ctx, W, H) {
    if (!props) prep();
    layout();
    ground(ctx, W, H);
    for (const g of gems) gemShape(ctx, sxw(g.x), syw(g.y), (g.v > 1 ? 7 : 5) * geo.s, g.v > 1 ? C.gemBig : C.gem);
    const list = enemies.slice().sort((a, b) => a.y - b.y);
    let heroDrawn = false;
    for (const e of list) { if (!heroDrawn && e.y > hero.y) { drawHero(ctx); heroDrawn = true; } creature(ctx, e); }
    if (!heroDrawn) drawHero(ctx);
    for (const b of bolts) disc(ctx, sxw(b.x), syw(b.y), 3.5 * geo.s, C.bolt);
    for (let k = 0; k < orbs; k++) {
      const a = time * 3 + k * Math.PI * 2 / orbs, x = sxw(hero.x + Math.cos(a) * 62), y = syw(hero.y + Math.sin(a) * 62);
      disc(ctx, x, y, 8 * geo.s, C.orb); disc(ctx, x, y, 3.5 * geo.s, '#e6f9ff');
    }
    PP.drawFx();
    hud(ctx, W, H);
    if (touchUI && !choosing) {
      const r = 46, bx = stick.on ? stick.ox : 74, by = stick.on ? stick.oy : H - 74;
      ctx.strokeStyle = 'rgba(242,242,247,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.stroke();
      disc(ctx, bx + (stick.on ? clamp(stick.dx, -r, r) : 0), by + (stick.on ? clamp(stick.dy, -r, r) : 0), 20, 'rgba(242,242,247,.35)');
    }
    if (choosing) drawChoices(ctx, W, H);
  }
  function hud(ctx, W, H) {
    // riga 1: cuori a sinistra, tempo al centro (a destra ci sono pausa e audio)
    const sp = Math.min(24, (W / 2 - 60) / Math.max(1, hero.max));
    const hs = Math.min(1, sp / 22);
    for (let k = 0; k < hero.max; k++) heart(ctx, 24 + k * sp, 30, k < hero.hp, hs);
    PP.text(fmt(time), W / 2, 30, 22, '#f2f2f7', 'center', 800);
    // riga 2: barra del livello
    const bw = Math.min(W - 32, 440), bx = W / 2 - bw / 2, by = 62;
    ctx.fillStyle = '#14141d'; ctx.beginPath(); ctx.roundRect(bx, by, bw, 20, 10); ctx.fill();
    ctx.strokeStyle = '#252532'; ctx.lineWidth = 1; ctx.stroke();
    PP.text(`Lv ${level}`, bx + 12, by + 10.5, 11, '#f2f2f7', 'left', 800);
    const fx = bx + 48, fw = bw - 51;
    ctx.fillStyle = '#1c1c27'; ctx.beginPath(); ctx.roundRect(fx, by + 4, fw, 12, 6); ctx.fill();
    ctx.fillStyle = C.xp; ctx.beginPath(); ctx.roundRect(fx, by + 4, Math.max(12, fw * clamp(xp / need, 0, 1)), 12, 6); ctx.fill();
    PP.text(`${kills} kills`, bx + bw - 4, by + 34, 12, '#a1a1b3', 'right', 700);
  }
  function drawChoices(ctx, W, H) {
    ctx.fillStyle = 'rgba(10,10,15,.78)'; ctx.fillRect(0, 0, W, H);
    const narrow = W < 640;
    const cw = narrow ? Math.min(W - 32, 360) : Math.min(220, (W - 60) / 3);
    const ch = narrow ? Math.min(84, (H - 200) / 3 - 10) : 150;
    const total = narrow ? ch * 3 + 20 : ch;
    const top = Math.max(110, (H - total) / 2 + 16);
    PP.text('LEVEL UP', W / 2, top - 46, 11, '#8e8ea3', 'center', 700);
    PP.text(`Level ${level} · choose a power`, W / 2, top - 24, narrow ? 19 : 22, '#f2f2f7', 'center', 800);
    choiceBtns = choosing.map((u, i) => {
      const x = narrow ? W / 2 - cw / 2 : W / 2 - (cw * 3 + 20) / 2 + i * (cw + 10);
      const y = narrow ? top + i * (ch + 10) : top;
      const sel = i === focusIdx;
      ctx.fillStyle = sel ? '#1c1c27' : '#14141d'; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 14); ctx.fill();
      ctx.strokeStyle = sel ? '#7c5cfc' : '#252532'; ctx.lineWidth = sel ? 2 : 1; ctx.stroke();
      if (narrow) {
        disc(ctx, x + 30, y + ch / 2, 15, '#6a4af0'); PP.text(`${i + 1}`, x + 30, y + ch / 2 + 1, 14, '#ffffff', 'center', 800);
        PP.text(u.name, x + 56, y + ch / 2 - 11, 16, '#f2f2f7', 'left', 800);
        PP.text(u.desc, x + 56, y + ch / 2 + 12, 13, '#a1a1b3', 'left', 600);
      } else {
        disc(ctx, x + cw / 2, y + 34, 15, '#6a4af0'); PP.text(`${i + 1}`, x + cw / 2, y + 35, 14, '#ffffff', 'center', 800);
        PP.text(u.name, x + cw / 2, y + 74, 16, '#f2f2f7', 'center', 800);
        wrap(u.desc, cw - 24, 13).forEach((ln, k) => PP.text(ln, x + cw / 2, y + 100 + k * 17, 13, '#a1a1b3', 'center', 600));
      }
      return { x, y, w: cw, h: ch, u };
    });
  }
  function wrap(str, maxW, size) {
    const ctx = PP.ctx; ctx.font = `600 ${size}px ${PP.FONT}`;
    const out = []; let line = '';
    for (const w of str.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out;
  }
  function drawHero(ctx) { if (hero.inv > 0 && Math.sin(time * 40) > 0) return; heroSprite(ctx, sxw(hero.x), syw(hero.y), geo.s); }
  function heart(ctx, x, y, full, s = 1) {
    ctx.fillStyle = full ? C.heart : 'rgba(242,242,247,.18)';
    ctx.beginPath(); ctx.moveTo(x, y + 7 * s); ctx.bezierCurveTo(x - 12 * s, y - 1 * s, x - 7 * s, y - 11 * s, x, y - 4 * s); ctx.bezierCurveTo(x + 7 * s, y - 11 * s, x + 12 * s, y - 1 * s, x, y + 7 * s); ctx.fill();
  }

  // ── INPUT ───────────────────────────────────────
  let choiceBtns = [], touchUI = false, auto = false, focusIdx = 0;
  const stick = { on: false, dx: 0, dy: 0, id: null, ox: 0, oy: 0 };
  function pointerDown(p) {
    if (choosing) { const b = choiceBtns.find(q => inRect(p, q)); if (b) pick(b.u); return; }
    if (p.type === 'touch' || p.type === 'pen') touchUI = true;
    stick.on = true; stick.id = p.id; stick.ox = p.x; stick.oy = p.y; stick.dx = 0; stick.dy = 0;
    // tocco nella zona in basso a sinistra: lo stick resta fisso lì; altrove lo stick nasce sotto il dito
    if (touchUI && p.x < PP.W * 0.4 && p.y > PP.H * 0.5) { stick.ox = 74; stick.oy = PP.H - 74; stick.dx = p.x - stick.ox; stick.dy = p.y - stick.oy; }
  }
  function pointerMove(p) { if (stick.on && p.id === stick.id) { stick.dx = p.x - stick.ox; stick.dy = p.y - stick.oy; } }
  function pointerUp(p) { if (p.id === stick.id) releaseInput(); }
  function releaseInput() { stick.on = false; stick.dx = stick.dy = 0; stick.id = null; }
  function keyDown(code) {
    if (!choosing) return;
    if (/^(Digit|Numpad)[1-3]$/.test(code)) return pick(choosing[+code.slice(-1) - 1]);
    if (code === 'ArrowLeft' || code === 'ArrowUp' || code === 'KeyA' || code === 'KeyW') focusIdx = (focusIdx + 2) % 3;
    if (code === 'ArrowRight' || code === 'ArrowDown' || code === 'KeyD' || code === 'KeyS') focusIdx = (focusIdx + 1) % 3;
    if (code === 'Enter' || code === 'Space') pick(choosing[focusIdx]);
  }

  function demo(n) {
    start(); auto = true; layout();
    if (n === 1) { orbs = 1; hero.multi = 2; }
    if (n === 2) { orbs = 3; hero.multi = 3; hero.dmg = 25; }
    for (let k = 0; k < [0, 1500, 3600, 300][n]; k++) update(1 / 60);
    if (n === 3) { level = 2; choosing = PP.shuffle(UPS.slice()).slice(0, 3); focusIdx = 0; }
    PP.clearFx();
  }
  const _start = start;

  function icon(c, S) {
    c.fillStyle = C.ground; c.fillRect(0, 0, S, S);
    c.fillStyle = C.tile; c.fillRect(0, S * 0.33, S, Math.max(1, S / 140)); c.fillRect(S * 0.66, 0, Math.max(1, S / 140), S);
    const saved = { geo, cam, time, hero };
    geo = { W: S, H: S, s: S / 140 }; cam = { x: 0, y: 0 }; time = 1;
    hero = { face: 1, step: 0, inv: 0, x: 0, y: 0 };
    const es = [{ kind: 'slime', x: -40, y: -35, r: 14, col: C.slime, ph: 0, hit: 0, hp: 1, max: 1 }, { kind: 'brute', x: 42, y: -24, r: 18, col: C.brute, ph: 1, hit: 0, hp: 1, max: 1 }, { kind: 'bat', x: -34, y: 40, r: 10, col: C.bat, ph: 2, hit: 0, hp: 1, max: 1 }];
    for (const e of es) creature(c, e);
    heroSprite(c, S / 2, S / 2, S / 110);
    disc(c, S * 0.72, S * 0.36, S * 0.03, C.bolt);
    ({ geo, cam, time, hero } = saved);
  }

  PP.run({
    id: GAME_ID,
    title: 'Arena Survivor',
    intro: 'Hordes of monsters close in from every side. Your hero fires on their own — you just move.\nCollect gems, level up and pick a new power each time.',
    stats: () => [{ label: 'Best time', value: fmt(store.get('best', 0)), hi: true }, { label: 'Games', value: store.get('played', 0) }],
    playLabel: 'Survive',
    pauseText: () => `${fmt(time)} · level ${level} · ${kills} kills`,
    init() {
      touchUI = 'ontouchstart' in window && matchMedia('(pointer: coarse)').matches;
      // un dito o un tasto rilasciato fuori dal gioco (menu, cambio scheda) non deve lasciare l'eroe in moto
      window.addEventListener('pointerup', e => { if (e.pointerId === stick.id) releaseInput(); });
      window.addEventListener('pointercancel', e => { if (e.pointerId === stick.id) releaseInput(); });
      const clear = () => { releaseInput(); for (const k in PP.keys) PP.keys[k] = false; };
      window.addEventListener('blur', clear);
      document.addEventListener('visibilitychange', clear);
    },
    start() { auto = false; _start(); }, update, draw, pointerDown, pointerMove, pointerUp, keyDown, demo, icon,
  });
})();
