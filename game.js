// ================================================================
//  ARENA SURVIVOR — PewPlay
//  @bg #0a0a0f
//  @accent #ff8a3d
//  Sopravvivi alle orde: il tuo eroe spara da solo al nemico più
//  vicino, tu pensi a muoverti. Raccogli gemme, sali di livello e
//  scegli un potenziamento ogni volta.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  // Palette del campo: arena di pietra, forme piene e semplici. Due versioni che seguono il tema
  // del sito (chiaro di giorno, scuro di notte): cambiano sull'evento "pewplay-theme".
  const THEMES = {
    dark: {
      ground: '#18232a', tile: '#1f2d35', rock: '#2c3d46', tuft: '#2b5546', pebble: '#3a4d57',
      slime: '#8fd65a', bat: '#b58cf0', brute: '#f0754f', horn: '#f6e7c8',
      robe: '#6f83e6', hood: '#ff8a3d', skin: '#f5cfae', staff: '#b07c48',
      bolt: '#ffc94a', orb: '#5fd6ff', orbCore: '#e6f9ff', gem: '#5fd6ff', gemBig: '#ff7ac8', heart: '#ff5a6a', xp: '#5fd6ff',
      shadow: 'rgba(0,0,0,.28)', text: '#f2f2f7', text2: '#a1a1b3', panel: '#14141d', track: '#1c1c27', border: '#252532',
      heartOff: 'rgba(242,242,247,.18)', stick: 'rgba(242,242,247,.28)', knob: 'rgba(242,242,247,.38)', bar: 'rgba(0,0,0,.55)',
    },
    light: {
      ground: '#e7e2d6', tile: '#d9d2c2', rock: '#cec6b3', tuft: '#93c19f', pebble: '#c3bba7',
      slime: '#4fa52a', bat: '#8b62d9', brute: '#e2603a', horn: '#6b5440',
      robe: '#5f74d6', hood: '#ff8a3d', skin: '#f5cfae', staff: '#9a6a3a',
      bolt: '#e89a00', orb: '#1b9bd1', orbCore: '#dff4fc', gem: '#1b9bd1', gemBig: '#d9439a', heart: '#e2394c', xp: '#1b9bd1',
      shadow: 'rgba(60,45,20,.16)', text: '#161622', text2: '#5f5f73', panel: '#ffffff', track: '#f3f2f7', border: '#e2e1e8',
      heartOff: 'rgba(22,22,34,.16)', stick: 'rgba(22,22,34,.25)', knob: 'rgba(22,22,34,.3)', bar: 'rgba(22,22,34,.2)',
    },
  };
  const C = {};
  function applyTheme() {
    const t = (window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark';
    Object.assign(C, THEMES[t] || THEMES.dark);
    if (enemies) for (const e of enemies) e.col = C[e.kind];
  }
  window.addEventListener('pewplay-theme', applyTheme);
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function disc(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill(); }
  function shadow(ctx, x, y, rx, ry) { ctx.fillStyle = C.shadow; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }

  const GAME_ID = 'arena-survivor';
  PP.id = GAME_ID;   // i salvataggi servono già prima di PP.run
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
  applyTheme();

  // Modi: "endless" (con livello di difficoltà) e "sprint" (5 minuti, orda più rapida, livello Normal)
  const LEVELS = ['Easy', 'Normal', 'Hard'];
  const DIFF = [
    { hearts: 6, hp: 0.8, sp: 0.9, spawn: 1.25 },
    { hearts: 5, hp: 1, sp: 1, spawn: 1 },
    { hearts: 4, hp: 1.25, sp: 1.08, spawn: 0.82 },
  ];
  const SPRINT = 300;
  let cfg = { mode: 'endless', level: 1 };
  let D = DIFF[1], ramp = 1;
  // record per livello; il vecchio record unico diventa quello di Normal
  if (store.get('best-1', null) === null && store.get('best', 0) > 0) store.set('best-1', store.get('best', 0));
  const bestKey = () => cfg.mode === 'sprint' ? 'sprint-best' : 'best-' + cfg.level;

  function prep() {
    D = cfg.mode === 'sprint' ? DIFF[1] : DIFF[cfg.level]; ramp = cfg.mode === 'sprint' ? 1.6 : 1;
    hero = { x: 0, y: 0, hp: D.hearts, max: D.hearts, speed: 150, dmg: 10, rate: 0.55, cd: 0, multi: 1, pierce: 0, magnet: 60, inv: 0, face: 1, step: 0 };
    enemies = []; bolts = []; gems = []; orbs = 0; time = 0; kills = 0; spawnT = 0; level = 1; xp = 0; need = 5; over = false; choosing = null;
    cam = { x: 0, y: 0 }; best = store.get(bestKey(), 0);
    const r = rng(4); props = Array.from({ length: 220 }, () => ({ x: (r() - 0.5) * 1600, y: (r() - 0.5) * 1600, k: Math.floor(r() * 3), s: 0.7 + r() * 0.6 }));
  }
  function start(opts) {
    if (opts) { cfg = Object.assign({}, cfg, opts); store.set('level', cfg.level); }
    prep(); store.set('played', store.get('played', 0) + 1);
  }

  function spawn() {
    const t = time * ramp / 60;
    const kind = Math.random() < Math.min(0.35, t * 0.08) ? 'bat' : Math.random() < Math.min(0.25, t * 0.05) ? 'brute' : 'slime';
    const a = Math.random() * Math.PI * 2, d = Math.max(geo.W, geo.H) / geo.s * 0.62;
    const hpMul = (1 + t * 0.35) * D.hp;
    const base = { slime: { hp: 18, sp: 52, r: 14, dmg: 1, col: C.slime }, bat: { hp: 10, sp: 95, r: 11, dmg: 1, col: C.bat }, brute: { hp: 70, sp: 38, r: 22, dmg: 2, col: C.brute } }[kind];
    enemies.push({ kind, x: hero.x + Math.cos(a) * d, y: hero.y + Math.sin(a) * d, hp: base.hp * hpMul, max: base.hp * hpMul, sp: base.sp * (1 + t * 0.05) * D.sp, r: base.r, dmg: base.dmg, col: base.col, hit: 0, ph: Math.random() * 6 });
  }

  function update(dt) {
    if (!hero || over || choosing) return;
    dt = Math.min(dt, 1 / 30);
    time += dt;
    if (cfg.mode === 'sprint' && time >= SPRINT && !auto) { time = SPRINT; return end(true); }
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
    if (spawnT <= 0) { const tt = time * ramp; const n = 1 + Math.floor(tt / 40); for (let k = 0; k < n; k++) spawn(); spawnT = Math.max(0.25, 1.3 - tt / 120) * D.spawn; }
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
    choosing = pool.slice(0, 3); releaseInput();
    sfx.tone(660, 0.1, 'triangle', 0.08); setTimeout(() => sfx.tone(990, 0.15, 'triangle', 0.08), 120);
    if (!auto) showChoices();
  }
  // scelta del potere nel pannello unico: pulsanti grandi, tasti 1–3, frecce + Invio
  function showChoices() {
    PP.panel({
      eyebrow: 'Level up', text: `Level ${level} · choose a power`, guard: 400,
      buttons: choosing.map((u, i) => ({ num: i + 1, label: u.name, sub: u.desc, onClick: () => pick(u) })),
    });
    if (PP.panelPrimary) PP.panelPrimary.focus({ preventScroll: true });
  }
  function pick(u) {
    if (u.id === 'dmg') hero.dmg *= 1.3; if (u.id === 'rate') hero.rate *= 0.8; if (u.id === 'multi') hero.multi++;
    if (u.id === 'speed') hero.speed *= 1.12; if (u.id === 'orb') orbs++; if (u.id === 'pierce') hero.pierce++;
    if (u.id === 'heal') { hero.max++; hero.hp = hero.max; } if (u.id === 'magnet') hero.magnet *= 1.5;
    choosing = null; sfx.tone(880, 0.08, 'sine', 0.07);
    if (!auto) PP.hidePanel();
  }
  function end(won) {
    over = true; releaseInput();
    const sc = Math.floor(time), rec = sc > best; if (rec) store.set(bestKey(), sc);
    if (won) { store.set('sprint-wins', store.get('sprint-wins', 0) + 1); sfx.win(); } else sfx.lose();
    PP.game.overDelay = won ? 400 : 700;
    const where = cfg.mode === 'sprint' ? 'in the 5-minute run' : 'on ' + LEVELS[cfg.level];
    PP.over({
      eyebrow: won ? 'You survived!' : 'Game over',
      text: won ? 'Five minutes against the horde. The arena is yours.' : `You lasted ${fmt(time)} ${where}.`,
      badge: rec && best > 0 && !won ? 'New best' : '',
      stats: [{ label: 'Time', value: fmt(time) }, { label: 'Kills', value: kills }, { label: 'Level', value: level }],
    });
  }
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ── DISEGNO ─────────────────────────────────────
  function layout() { const W = PP.W, H = PP.H, s = Math.max(0.8, Math.min(W, H) / 470); geo = { W, H, s }; }
  // margini dal bordo dello schermo: la barra in alto (cuori, tempo; pausa/audio a destra) sta a 24 px dai lati
  // e 16 px dall'alto, lontana dagli angoli arrotondati; la levetta resta a 24 px dai lati e 26 dal fondo e
  // non nasce mai negli angoli né sotto la barra in alto. In più la zona sicura del telefono.
  const HEAD_X = 24, HEAD_Y = 16, BTN_W = 96, BTN_H = 44, CTRL_SIDE = 30, CTRL_BOTTOM = 44, STICK_R = 40, KNOB_R = 17;
  let SAFE = { t: 0, r: 0, b: 0, l: 0 }, safeKey = '';
  function readSafe() {
    const k = PP.W + 'x' + PP.H;
    if (k === safeKey) return;
    safeKey = k;
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    const cs = getComputedStyle(d);
    SAFE = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    d.remove();
  }
  const hudBottom = () => SAFE.t + (PP.W <= 640 ? 150 : 104);    // pannelli HUD in alto (in verticale il punteggio sta sotto)
  // centro della levetta: dentro i margini, mai negli angoli né sopra la barra in alto
  function stickHome() { return { x: SAFE.l + CTRL_SIDE + STICK_R, y: PP.H - SAFE.b - CTRL_BOTTOM - STICK_R }; }
  function clampStick(x, y) {
    const lo = SAFE.l + CTRL_SIDE + STICK_R, hi = PP.W - SAFE.r - CTRL_SIDE - STICK_R;
    const top = hudBottom() + 8 + STICK_R, bot = PP.H - SAFE.b - CTRL_BOTTOM - STICK_R;
    return { x: lo > hi ? PP.W / 2 : clamp(x, lo, hi), y: top > bot ? bot : clamp(y, top, bot) };
  }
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
    if (e.hp < e.max && e.kind === 'brute') { ctx.fillStyle = C.bar; ctx.fillRect(x - r, y - r * 1.6, r * 2, 4); ctx.fillStyle = C.heart; ctx.fillRect(x - r, y - r * 1.6, r * 2 * e.hp / e.max, 4); }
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
    const T = 80, x0 = Math.floor((cam.x - W / 2 / geo.s) / T) * T, y0 = Math.floor((cam.y - H / 2 / geo.s) / T) * T;
    // lastre alternate, come un pavimento d'arena
    ctx.globalAlpha = 0.38; ctx.fillStyle = C.tile;
    for (let wx = x0; sxw(wx) < W; wx += T) for (let wy = y0; syw(wy) < H; wy += T)
      if (((wx / T + wy / T) % 2 + 2) % 2 === 0) ctx.fillRect(sxw(wx), syw(wy), T * geo.s + 1, T * geo.s + 1);
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.tile;
    for (let wx = x0; sxw(wx) < W; wx += T) ctx.fillRect(Math.round(sxw(wx)), 0, 1, H);
    for (let wy = y0; syw(wy) < H; wy += T) ctx.fillRect(0, Math.round(syw(wy)), W, 1);
    for (const p of props) {
      // decorazioni ripetute ogni 1600 unità: l'arena non resta mai vuota, ovunque vada il mago
      const wx = cam.x + (((p.x - cam.x + 800) % 1600) + 1600) % 1600 - 800;
      const wy = cam.y + (((p.y - cam.y + 800) % 1600) + 1600) % 1600 - 800;
      const x = sxw(wx), y = syw(wy); if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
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
    for (const g of gems) gemShape(ctx, sxw(g.x), syw(g.y), (g.v > 1 ? 7 : 5) * geo.s * (1 + Math.sin(time * 5 + g.x) * 0.12), g.v > 1 ? C.gemBig : C.gem);
    const list = enemies.slice().sort((a, b) => a.y - b.y);
    let heroDrawn = false;
    for (const e of list) { if (!heroDrawn && e.y > hero.y) { drawHero(ctx); heroDrawn = true; } creature(ctx, e); }
    if (!heroDrawn) drawHero(ctx);
    for (const b of bolts) { ctx.globalAlpha = 0.3; disc(ctx, sxw(b.x), syw(b.y), 8 * geo.s, C.bolt); ctx.globalAlpha = 1; disc(ctx, sxw(b.x), syw(b.y), 3.5 * geo.s, C.bolt); }
    for (let k = 0; k < orbs; k++) {
      const a = time * 3 + k * Math.PI * 2 / orbs, x = sxw(hero.x + Math.cos(a) * 62), y = syw(hero.y + Math.sin(a) * 62);
      disc(ctx, x, y, 8 * geo.s, C.orb); disc(ctx, x, y, 3.5 * geo.s, C.orbCore);
    }
    PP.drawFx();
    // luce calda attorno al mago e bordi appena scuriti: l'arena si legge tutta
    const hx = sxw(hero.x), hy = syw(hero.y), R = Math.max(W, H) * 0.72;
    const vg = ctx.createRadialGradient(hx, hy, R * 0.25, hx, hy, R);
    vg.addColorStop(0, 'rgba(255,190,90,0.07)'); vg.addColorStop(0.65, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.20)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    syncHud();
    if (touchUI && !choosing && PP.state === 'playing') {
      const r = STICK_R, home = stickHome(), bx = stick.on ? stick.ox : home.x, by = stick.on ? stick.oy : home.y;
      // poco invasivo a riposo (piccolo e semitrasparente), chiaro mentre si trascina
      ctx.globalAlpha = stick.on ? 0.9 : 0.26;
      disc(ctx, bx, by, r, C.bar);
      ctx.strokeStyle = C.stick; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.stroke();
      const m = Math.hypot(stick.dx, stick.dy), lim = r - KNOB_R, f = stick.on && m > lim ? lim / m : 1;
      ctx.globalAlpha = stick.on ? 0.95 : 0.42;
      disc(ctx, bx + (stick.on ? stick.dx * f : 0), by + (stick.on ? stick.dy * f : 0), KNOB_R, C.hood);
      ctx.globalAlpha = 1;
    }
  }
  // HUD in pagina (come Beach Volley): modalità e cuori in alto a sinistra,
  // tempo e uccisioni grandi in alto al centro, barra gemme sotto.
  const hudMode = document.getElementById('hud-mode'), hudName = document.getElementById('hud-mode-name'),
        hudHearts = document.getElementById('hud-hearts'), sb = document.getElementById('scoreboard'),
        sbTime = document.getElementById('sb-time'), sbTimeLab = document.getElementById('sb-time-lab'),
        sbKills = document.getElementById('sb-kills'), sbLevel = document.getElementById('sb-level'),
        xpFill = document.getElementById('xp-fill');
  let hudCache = '';
  function syncHud() {
    const show = PP.state !== 'menu';
    hudMode.classList.toggle('hidden', !show);
    sb.classList.toggle('hidden', !show);
    if (!show || !hero) return;
    const t = cfg.mode === 'sprint' ? fmt(Math.max(0, SPRINT - time)) : fmt(time);
    const key = [cfg.mode, cfg.level, hero.hp, hero.max, t, kills, level, xp, need].join('|');
    if (key === hudCache) return;
    hudCache = key;
    hudName.textContent = cfg.mode === 'sprint' ? '5-minute run' : `Endless · ${LEVELS[cfg.level]}`;
    let hearts = '';
    for (let k = 0; k < hero.max; k++) hearts += k < hero.hp ? '♥' : '<span class="off">♥</span>';
    hudHearts.innerHTML = hearts;
    sbTimeLab.textContent = cfg.mode === 'sprint' ? 'Time left' : 'Time';
    sbTime.textContent = t;
    sbKills.textContent = kills;
    sbLevel.textContent = level;
    xpFill.style.width = Math.round(clamp(xp / need, 0, 1) * 100) + '%';
  }
  function drawHero(ctx) { if (hero.inv > 0 && Math.sin(time * 40) > 0) return; heroSprite(ctx, sxw(hero.x), syw(hero.y), geo.s); }

  // ── INPUT ───────────────────────────────────────
  let touchUI = false, auto = false;
  const stick = { on: false, dx: 0, dy: 0, id: null, ox: 0, oy: 0, rx: 0, ry: 0 };
  function pointerDown(p) {
    if (choosing) return;
    if (p.type === 'touch' || p.type === 'pen') touchUI = true;
    readSafe();
    // lo stick nasce sotto il dito, ma spostato dentro i margini (mai negli angoli né sotto la barra in alto);
    // tocco nella zona in basso a sinistra: lo stick resta fisso al suo posto
    // (la direzione si misura dal punto in cui è sceso il dito, così un tocco vicino al bordo non muove l'eroe)
    const home = touchUI && p.x < PP.W * 0.4 && p.y > PP.H * 0.5, o = home ? stickHome() : clampStick(p.x, p.y);
    stick.on = true; stick.id = p.id; stick.ox = o.x; stick.oy = o.y;
    stick.rx = home ? o.x : p.x; stick.ry = home ? o.y : p.y; stick.dx = p.x - stick.rx; stick.dy = p.y - stick.ry;
  }
  function pointerMove(p) { if (stick.on && p.id === stick.id) { stick.dx = p.x - stick.rx; stick.dy = p.y - stick.ry; } }
  function pointerUp(p) { if (p.id === stick.id) releaseInput(); }
  function releaseInput() { stick.on = false; stick.dx = stick.dy = 0; stick.id = null; }
  // tasti 1–3 mentre il pannello della scelta è aperto
  function panelKey(code) {
    if (!choosing || PP.state !== 'playing') return false;
    if (/^(Digit|Numpad)[1-3]$/.test(code)) { PP.panelChoose(+code.slice(-1) - 1); return true; }
    return false;
  }

  function demo(n) {
    start(); auto = true; layout();
    if (n === 1) { orbs = 1; hero.multi = 2; }
    if (n === 2) { orbs = 3; hero.multi = 3; hero.dmg = 25; }
    hero.magnet = 170;
    for (let k = 0; k < [0, 1500, 4800, 300][n]; k++) update(1 / 60);
    if (n === 3) { auto = false; level = 2; xp = need; levelUp(); }
    PP.clearFx();
  }
  const _start = start;

  // schermata iniziale: livello, record e pulsanti dei due modi
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));
  cfg.level = clamp(store.get('level', 1), 0, 2);
  function paintMenu() {
    segBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === cfg.level)));
    const b = store.get('best-' + cfg.level, 0), w = store.get('sprint-wins', 0);
    const parts = [];
    if (b) parts.push(`Best on ${LEVELS[cfg.level]}: ${fmt(b)}`);
    const sb = store.get('sprint-best', 0);
    if (w) parts.push(`5-minute runs won: ${w}`); else if (sb) parts.push(`Best 5-minute run: ${fmt(sb)}`);
    document.getElementById('record').textContent = parts.join(' · ');
  }
  function press(btn, fn) { btn.addEventListener('click', e => { e.stopPropagation(); sfx.click(); btn.blur(); fn(); }); }
  segBtns.forEach(b => press(b, () => { cfg.level = Number(b.dataset.level); store.set('level', cfg.level); paintMenu(); }));
  press(document.getElementById('btn-endless'), () => { auto = false; PP.start({ mode: 'endless', level: cfg.level }); });
  press(document.getElementById('btn-sprint'), () => { auto = false; PP.start({ mode: 'sprint', level: cfg.level }); });

  PP.run({
    id: GAME_ID,
    title: 'Arena Survivor',
    pauseText: () => `${cfg.mode === 'sprint' ? fmt(Math.max(0, SPRINT - time)) + ' left' : fmt(time)} · level ${level} · ${kills} ${kills === 1 ? 'kill' : 'kills'}`,
    onMenu() { auto = false; releaseInput(); paintMenu(); },
    onPause() { releaseInput(); },
    onResume() { if (choosing) showChoices(); },
    init() {
      touchUI = 'ontouchstart' in window && matchMedia('(pointer: coarse)').matches;
      // un dito o un tasto rilasciato fuori dal gioco (menu, cambio scheda) non deve lasciare l'eroe in moto
      window.addEventListener('pointerup', e => { if (e.pointerId === stick.id) releaseInput(); });
      window.addEventListener('pointercancel', e => { if (e.pointerId === stick.id) releaseInput(); });
      const clear = () => { releaseInput(); for (const k in PP.keys) PP.keys[k] = false; };
      window.addEventListener('blur', clear);
      document.addEventListener('visibilitychange', clear);
    },
    start(opts) { auto = false; _start(opts); }, update, draw, pointerDown, pointerMove, pointerUp, panelKey, demo,
  });
})();
