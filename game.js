// ================================================================
//  ARENA SURVIVOR — PewPlay
//  @bg #10140e
//  @accent #ffcf4a
//  @files art.js
//  Sopravvivi alle orde: il tuo eroe spara da solo al nemico più
//  vicino, tu pensi a muoverti. Raccogli gemme, sali di livello e
//  scegli un potenziamento ogni volta.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;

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
    const r = A.rng(4); props = Array.from({ length: 80 }, () => ({ x: (r() - 0.5) * 3000, y: (r() - 0.5) * 3000, k: Math.floor(r() * 3), s: 0.7 + r() * 0.6 }));
  }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }

  function spawn() {
    const t = time / 60;
    const kind = Math.random() < Math.min(0.35, t * 0.08) ? 'bat' : Math.random() < Math.min(0.25, t * 0.05) ? 'brute' : 'slime';
    const a = Math.random() * Math.PI * 2, d = Math.max(geo.W, geo.H) / geo.s * 0.62;
    const hpMul = 1 + t * 0.35;
    const base = { slime: { hp: 18, sp: 52, r: 14, dmg: 1, col: '#6fcf5a' }, bat: { hp: 10, sp: 95, r: 11, dmg: 1, col: '#9a6acf' }, brute: { hp: 70, sp: 38, r: 22, dmg: 2, col: '#cf6a4a' } }[kind];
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
    if (e.hp <= 0) { kills++; gems.push({ x: e.x, y: e.y, v: e.kind === 'brute' ? 4 : 1 }); PP.burst(sxw(e.x), syw(e.y), [e.col, '#fff'], 10, 160, 3, 0.4, 0); sfx.noise(0.06, 0.05, 2200); }
  }
  function levelUp() {
    xp -= need; level++; need = Math.round(need * 1.35 + 3);
    const pool = PP.shuffle(UPS.filter(u => !(u.id === 'orb' && orbs >= 4)));
    choosing = pool.slice(0, 3);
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
    A.shadow(ctx, x, y + r * 0.8, r, r * 0.35, 0.4);
    if (e.kind === 'bat') {
      const f = Math.sin(time * 18 + e.ph) * r * 0.6;
      ctx.fillStyle = A.shade(col, -0.3);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - r * 1.4, y - r - f, x - r * 2, y + f * 0.3); ctx.quadraticCurveTo(x - r, y + r * 0.2, x, y); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + r * 1.4, y - r - f, x + r * 2, y + f * 0.3); ctx.quadraticCurveTo(x + r, y + r * 0.2, x, y); ctx.fill();
      A.ball(ctx, x, y, r * 0.7, col);
    } else {
      const squish = e.kind === 'slime' ? 1 + Math.sin(time * 8 + e.ph) * 0.12 : 1;
      ctx.save(); ctx.translate(x, y + r * 0.2); ctx.scale(squish, 1 / squish);
      A.ball(ctx, 0, 0, r, col, { light: 0.4 });
      if (e.kind === 'brute') { ctx.fillStyle = '#f4e6c8'; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.6); ctx.lineTo(-r * 0.75, -r * 1.2); ctx.lineTo(-r * 0.25, -r * 0.8); ctx.moveTo(r * 0.5, -r * 0.6); ctx.lineTo(r * 0.75, -r * 1.2); ctx.lineTo(r * 0.25, -r * 0.8); ctx.fill(); }
      ctx.restore();
    }
    // occhi rivolti all'eroe
    const a = Math.atan2(hero.y - e.y, hero.x - e.x), ex = Math.cos(a) * r * 0.18, ey = Math.sin(a) * r * 0.18;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - r * 0.3 + ex, y - r * 0.1 + ey, r * 0.2, 0, 7); ctx.arc(x + r * 0.3 + ex, y - r * 0.1 + ey, r * 0.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#1a1020'; ctx.beginPath(); ctx.arc(x - r * 0.3 + ex * 1.6, y - r * 0.1 + ey * 1.6, r * 0.1, 0, 7); ctx.arc(x + r * 0.3 + ex * 1.6, y - r * 0.1 + ey * 1.6, r * 0.1, 0, 7); ctx.fill();
    if (e.hp < e.max && e.kind === 'brute') { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - r, y - r * 1.5, r * 2, 4); ctx.fillStyle = '#ff6a5a'; ctx.fillRect(x - r, y - r * 1.5, r * 2 * e.hp / e.max, 4); }
  }
  function heroSprite(ctx, x, y, s) {
    const bob = Math.sin(hero.step) * 2 * s;
    A.shadow(ctx, x, y + 14 * s, 13 * s, 5 * s, 0.45);
    ctx.save(); ctx.translate(x, y + bob); ctx.scale(hero.face * s, s);
    // mantello
    ctx.fillStyle = '#7a2a3a'; ctx.beginPath(); ctx.moveTo(-8, -6); ctx.quadraticCurveTo(-16, 8 + Math.sin(hero.step) * 2, -10, 14); ctx.lineTo(4, 12); ctx.closePath(); ctx.fill();
    // corpo e testa
    A.ball(ctx, 0, 4, 10, '#3f6fb0');
    ctx.fillStyle = '#f1c9a5'; ctx.beginPath(); ctx.arc(1, -9, 8, 0, 7); ctx.fill();
    // cappuccio
    ctx.fillStyle = '#2b4c7a'; ctx.beginPath(); ctx.arc(0, -11, 9, Math.PI * 1.05, Math.PI * 2.0); ctx.lineTo(-8, -6); ctx.fill();
    ctx.fillStyle = '#1d1d24'; ctx.beginPath(); ctx.arc(4, -9, 1.6, 0, 7); ctx.fill();
    // bacchetta
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(8, 2); ctx.lineTo(15, -10); ctx.stroke();
    A.glow(ctx, 15, -11, 10, '#ffcf4a', 0.8);
    ctx.restore();
  }
  function draw(ctx, W, H) {
    if (!props) prep();
    layout();
    // erba scura del bosco con oggetti di scena
    const ox = -(cam.x * geo.s) % (256 * 0.8), oy = -(cam.y * geo.s) % (256 * 0.8);
    A.fillTex(ctx, 'grass', { color: '#2f4a26', seed: 8, scale: 0.8 }, 0, 0, W, H, ox, oy);
    for (const p of props) {
      const x = sxw(p.x), y = syw(p.y); if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      if (p.k === 0) { A.shadow(ctx, x, y + 8, 18 * p.s, 6, 0.3); A.ball(ctx, x, y, 14 * p.s * geo.s, '#5a5a5e', { light: 0.25 }); }
      if (p.k === 1) { ctx.fillStyle = 'rgba(80,140,60,.7)'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(x + (k - 2) * 4, y, 2, 9 * p.s, (k - 2) * 0.25, 0, 7); ctx.fill(); } }
      if (p.k === 2) { ctx.fillStyle = '#e8d8a0'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + k * 6, y + (k % 2) * 4, 2.2, 0, 7); ctx.fill(); } }
    }
    for (const g of gems) { const x = sxw(g.x), y = syw(g.y), r = (g.v > 1 ? 7 : 5) * geo.s; A.glow(ctx, x, y, r * 3, g.v > 1 ? '#ff6fd0' : '#6fe0ff', 0.4); ctx.fillStyle = g.v > 1 ? '#ff9ae0' : '#9ff0ff'; ctx.beginPath(); ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); }
    const list = enemies.slice().sort((a, b) => a.y - b.y);
    let heroDrawn = false;
    for (const e of list) { if (!heroDrawn && e.y > hero.y) { drawHero(ctx); heroDrawn = true; } creature(ctx, e); }
    if (!heroDrawn) drawHero(ctx);
    for (const b of bolts) { const x = sxw(b.x), y = syw(b.y); A.glow(ctx, x, y, 12 * geo.s, '#ffcf4a', 0.7); ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(x, y, 3 * geo.s, 0, 7); ctx.fill(); }
    for (let k = 0; k < orbs; k++) { const a = time * 3 + k * Math.PI * 2 / orbs, x = sxw(hero.x + Math.cos(a) * 62), y = syw(hero.y + Math.sin(a) * 62); A.glow(ctx, x, y, 22 * geo.s, '#6fe0ff', 0.6); A.ball(ctx, x, y, 7 * geo.s, '#9ff0ff'); }
    // luce di torcia attorno all'eroe
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(5,8,4,.75)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    PP.drawFx();
    // interfaccia
    for (let k = 0; k < hero.max; k++) heart(ctx, 22 + k * 24, 24, k < hero.hp);
    PP.text(fmt(time), W / 2, 26, 22, '#fff', 'center', 900);
    PP.text(`${kills} kills`, W - 120, 26, 13, 'rgba(255,255,255,.8)', 'right', 750);
    const bw = Math.min(W - 40, 420), bx = W / 2 - bw / 2;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.roundRect(bx, 44, bw, 10, 5); ctx.fill();
    ctx.fillStyle = '#6fe0ff'; ctx.beginPath(); ctx.roundRect(bx, 44, Math.max(6, bw * clamp(xp / need, 0, 1)), 10, 5); ctx.fill();
    PP.text(`Lv ${level}`, bx - 6, 49, 11, '#9ff0ff', 'right', 800);
    if (touchUI) { const r = 46, bx2 = 74, by = H - 74; ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.arc(bx2, by, r, 0, 7); ctx.fill(); A.ball(ctx, bx2 + (stick.on ? clamp(stick.dx, -r, r) : 0), by + (stick.on ? clamp(stick.dy, -r, r) : 0), 22, '#8a929c'); }
    if (choosing) {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
      PP.text(`Level ${level}! Choose a power`, W / 2, H * 0.24, 24, '#ffcf4a', 'center', 900);
      const cw = Math.min(220, (W - 40) / 3 - 10), ch = 150;
      choiceBtns = choosing.map((u, i) => {
        const x = W / 2 - (cw * 3 + 20) / 2 + i * (cw + 10), y = H * 0.34;
        A.panel(ctx, x, y, cw, ch, 16, '#2b3a5a', { depth: 5 });
        PP.text(u.name, x + cw / 2, y + 48, Math.min(17, cw / 10), '#fff', 'center', 850);
        PP.text(u.desc, x + cw / 2, y + 82, Math.min(13, cw / 14), 'rgba(255,255,255,.8)', 'center', 650);
        PP.text(`${i + 1}`, x + cw / 2, y + ch - 22, 13, '#ffcf4a', 'center', 900);
        return { x, y, w: cw, h: ch, u };
      });
    }
  }
  function drawHero(ctx) { if (hero.inv > 0 && Math.sin(time * 40) > 0) return; heroSprite(ctx, geo.W / 2 + (hero.x - cam.x) * geo.s, geo.H / 2 + (hero.y - cam.y) * geo.s, geo.s); }
  function heart(ctx, x, y, full) {
    ctx.fillStyle = full ? '#ff4d5e' : 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.moveTo(x, y + 7); ctx.bezierCurveTo(x - 12, y - 1, x - 7, y - 11, x, y - 4); ctx.bezierCurveTo(x + 7, y - 11, x + 12, y - 1, x, y + 7); ctx.fill();
  }

  // ── INPUT ───────────────────────────────────────
  let choiceBtns = [], touchUI = false, auto = false;
  const stick = { on: false, dx: 0, dy: 0, id: null, ox: 0, oy: 0 };
  function pointerDown(p) {
    if (choosing) { const b = choiceBtns.find(q => A.hit(p, q)); if (b) pick(b.u); return; }
    if (p.type === 'touch') touchUI = true;
    stick.on = true; stick.id = p.id; stick.ox = p.x; stick.oy = p.y; stick.dx = 0; stick.dy = 0;
    if (touchUI) { stick.ox = 74; stick.oy = PP.H - 74; stick.dx = p.x - stick.ox; stick.dy = p.y - stick.oy; if (p.x > PP.W * 0.4) { stick.ox = p.x; stick.oy = p.y; stick.dx = 0; stick.dy = 0; } }
  }
  function pointerMove(p) { if (stick.on && p.id === stick.id) { stick.dx = p.x - stick.ox; stick.dy = p.y - stick.oy; } }
  function pointerUp(p) { if (p.id === stick.id) { stick.on = false; stick.dx = stick.dy = 0; } }
  function keyDown(code) { if (choosing && /^Digit[1-3]$/.test(code)) pick(choosing[+code.slice(5) - 1]); }

  function demo(n) {
    start(); auto = true; layout();
    if (n === 1) { orbs = 1; hero.multi = 2; }
    if (n === 2) { orbs = 3; hero.multi = 3; hero.dmg = 25; }
    for (let k = 0; k < [0, 1500, 3600, 300][n]; k++) update(1 / 60);
    if (n === 3) { level = 2; choosing = PP.shuffle(UPS.slice()).slice(0, 3); }
    PP.clearFx();
  }
  const _start = start;

  function icon(c, S) {
    A.fillTex(c, 'grass', { color: '#2f4a26', seed: 8 }, 0, 0, S, S);
    const saved = { geo, cam, time, hero };
    geo = { W: S, H: S, s: S / 140 }; cam = { x: 0, y: 0 }; time = 1;
    hero = { face: 1, step: 0, inv: 0, x: 0, y: 0 };
    const es = [{ kind: 'slime', x: -40, y: -35, r: 14, col: '#6fcf5a', ph: 0, hit: 0, hp: 1, max: 1 }, { kind: 'brute', x: 42, y: -20, r: 20, col: '#cf6a4a', ph: 1, hit: 0, hp: 1, max: 1 }, { kind: 'bat', x: -30, y: 40, r: 10, col: '#9a6acf', ph: 2, hit: 0, hp: 1, max: 1 }];
    const hx = hero.x, hy = hero.y; hero.x = 0; hero.y = 0;
    for (const e of es) creature(c, e);
    heroSprite(c, S / 2, S / 2, S / 140);
    A.glow(c, S * 0.66, S * 0.38, S * 0.06, '#ffcf4a', 0.9);
    ({ geo, cam, time, hero } = saved); void hx; void hy;
  }

  PP.run({
    id: GAME_ID,
    title: 'Arena Survivor',
    intro: 'Hordes of monsters close in from every side. Your hero fires on their own — you just move.\nCollect gems, level up and pick a new power each time.',
    stats: () => [{ label: 'Best time', value: fmt(store.get('best', 0)), hi: true }, { label: 'Games', value: store.get('played', 0) }],
    playLabel: 'Survive',
    pauseText: () => `${fmt(time)} · level ${level} · ${kills} kills`,
    init() { touchUI = 'ontouchstart' in window && matchMedia('(pointer: coarse)').matches; },
    start() { auto = false; _start(); }, update, draw, pointerDown, pointerMove, pointerUp, keyDown, demo, icon,
  });
})();
