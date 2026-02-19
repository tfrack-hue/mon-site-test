// ============================================
//  ALPINE F1 — MINI JEU EN BLOCS
//  Évite les obstacles, gagne des points !
// ============================================

(function () {
  const canvas   = document.getElementById('gameCanvas');
  const ctx      = canvas.getContext('2d');
  const scoreEl  = document.getElementById('score');
  const bestEl   = document.getElementById('best-score');
  const levelEl  = document.getElementById('level');
  const startBtn = document.getElementById('startBtn');

  // Palette Alpine
  const BLUE       = '#0090FF';
  const BLUE_DARK  = '#003580';
  const PINK       = '#FF009C';
  const DARK_BG    = '#050A14';
  const DARK_CARD  = '#0A1528';
  const LANE_CLR   = '#1A2940';

  // Paramètres
  const LANE_COUNT  = 3;
  const ROAD_TOP    = 60;
  const ROAD_BOTTOM = canvas.height - 60;
  const ROAD_H      = ROAD_BOTTOM - ROAD_TOP;
  const LANE_H      = ROAD_H / LANE_COUNT;

  // État du jeu
  let state      = 'idle';  // idle | playing | paused | over
  let score      = 0;
  let bestScore  = 0;
  let level      = 1;
  let frame      = 0;
  let raf        = null;
  let laneIndex  = 1;       // voie 0,1,2 (du haut)
  let speed      = 4;

  // Décor : lignes de route
  const roadLines = [];
  for (let i = 0; i < 8; i++) {
    roadLines.push({ x: i * (canvas.width / 7) });
  }

  // Obstacles
  const obstacles = [];

  // Particules d'échappement
  const particles = [];

  // Étoiles en fond
  const stars = [];
  for (let i = 0; i < 40; i++) {
    stars.push({
      x: Math.random() * canvas.width,
      y: Math.random() * ROAD_TOP,
      size: Math.random() * 1.5 + 0.5,
      opacity: Math.random() * 0.6 + 0.2
    });
  }

  // ---- Helpers ----
  function laneY(idx) {
    return ROAD_TOP + idx * LANE_H + LANE_H / 2;
  }

  function playerCenterY() {
    return laneY(laneIndex);
  }

  function getLevel() {
    if (score < 200)  return 1;
    if (score < 500)  return 2;
    if (score < 1000) return 3;
    return 4;
  }

  function getSpeed() {
    const lvl = getLevel();
    return 3 + lvl * 1.5;
  }

  // ---- JOUEUR (voiture Alpine en blocs) ----
  const PLAYER = {
    w: 70, h: 28,
    x: 110,
    get y() { return playerCenterY(); }
  };

  function drawPlayer() {
    const px = PLAYER.x - PLAYER.w / 2;
    const py = PLAYER.y - PLAYER.h / 2;
    const w  = PLAYER.w;
    const h  = PLAYER.h;

    // Corps principal
    const grad = ctx.createLinearGradient(px, py, px + w, py + h);
    grad.addColorStop(0, BLUE);
    grad.addColorStop(0.5, BLUE_DARK);
    grad.addColorStop(1, PINK);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(px + 10, py + 4, w - 18, h - 8, 4);
    ctx.fill();

    // Nez
    ctx.fillStyle = BLUE;
    ctx.beginPath();
    ctx.moveTo(px + w - 8, py + 4);
    ctx.lineTo(px + w + 12, py + h / 2);
    ctx.lineTo(px + w - 8, py + h - 4);
    ctx.closePath();
    ctx.fill();

    // Cockpit (cabine)
    ctx.fillStyle = '#0a1528';
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(px + w / 2 + 2, py + h / 2, 12, 7, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    // Aile avant
    ctx.fillStyle = PINK;
    ctx.fillRect(px + w - 10, py + h - 7, 16, 4);

    // Aile arrière (verticale)
    ctx.fillStyle = BLUE;
    ctx.fillRect(px + 10, py - 4, 5, 10);

    // Roues
    const wheelPositions = [
      { x: px + 18, y: py - 4 },
      { x: px + 18, y: py + h - 5 },
      { x: px + w - 18, y: py - 4 },
      { x: px + w - 18, y: py + h - 5 }
    ];

    wheelPositions.forEach(wp => {
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(wp.x, wp.y + 4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = BLUE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // Glow
    ctx.shadowColor = BLUE;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(px + 10, py + 4, w - 18, h - 8, 4);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // ---- OBSTACLES ----
  const OBS_TYPES = [
    { label: 'Red Bull',  colorTop: '#1B0070', colorBot: '#FFD700', w: 64, h: 24 },
    { label: 'Ferrari',   colorTop: '#CC0000', colorBot: '#FFFFFF', w: 60, h: 24 },
    { label: 'Mercedes',  colorTop: '#00D2BE', colorBot: '#1D1D1D', w: 62, h: 24 },
    { label: 'Safety Car',colorTop: '#AAAAAA', colorBot: '#333333', w: 58, h: 24 },
  ];

  function spawnObstacle() {
    const type  = OBS_TYPES[Math.floor(Math.random() * OBS_TYPES.length)];
    const lane  = Math.floor(Math.random() * LANE_COUNT);
    const gap   = 80 + Math.random() * 60 / getSpeed();
    const lastX = obstacles.length ? obstacles[obstacles.length - 1].x : canvas.width + 200;

    // Éviter plusieurs obstacles dans la même voie consécutivement
    const sameCount = obstacles.filter(o => o.lane === lane && o.x > canvas.width).length;
    if (sameCount >= 2) return;

    obstacles.push({
      x: Math.max(canvas.width + 40, lastX + gap),
      lane,
      ...type
    });
  }

  function drawObstacle(obs) {
    const cx = obs.x;
    const cy = laneY(obs.lane);
    const hw = obs.w / 2;
    const hh = obs.h / 2;

    // Corps
    const g = ctx.createLinearGradient(cx - hw, cy - hh, cx + hw, cy + hh);
    g.addColorStop(0, obs.colorTop);
    g.addColorStop(1, obs.colorBot);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(cx - hw + 8, cy - hh + 4, obs.w - 16, obs.h - 8, 3);
    ctx.fill();

    // Nez (gauche car ils vont de droite à gauche)
    ctx.fillStyle = obs.colorTop;
    ctx.beginPath();
    ctx.moveTo(cx + hw - 8, cy - 4);
    ctx.lineTo(cx + hw + 10, cy);
    ctx.lineTo(cx + hw - 8, cy + 4);
    ctx.closePath();
    ctx.fill();

    // Label (mini)
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = 'bold 8px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(obs.label, cx + 2, cy + 3);

    // Roues
    [cy - hh - 2, cy + hh + 2].forEach(wy => {
      [cx - 10, cx + 10].forEach(wx => {
        ctx.fillStyle = '#333';
        ctx.beginPath();
        ctx.arc(wx, wy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = obs.colorTop;
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    });
  }

  // ---- PARTICULES ----
  function addParticles() {
    const px = PLAYER.x - PLAYER.w / 2 - 5;
    const py = PLAYER.y;
    for (let i = 0; i < 2; i++) {
      particles.push({
        x: px,
        y: py + (Math.random() - 0.5) * 6,
        vx: -(Math.random() * 3 + 1),
        vy: (Math.random() - 0.5) * 1.5,
        life: 30 + Math.random() * 20,
        maxLife: 40,
        size: Math.random() * 3 + 1,
        color: Math.random() > 0.5 ? PINK : BLUE
      });
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life--;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      const alpha = p.life / p.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  // ---- DESSIN PISTE ----
  function drawRoad() {
    // Fond piste
    ctx.fillStyle = '#0B1320';
    ctx.beginPath();
    ctx.roundRect(0, ROAD_TOP, canvas.width, ROAD_H, 0);
    ctx.fill();

    // Bordures piste
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 3;
    ctx.shadowColor = BLUE;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(0, ROAD_TOP);
    ctx.lineTo(canvas.width, ROAD_TOP);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, ROAD_BOTTOM);
    ctx.lineTo(canvas.width, ROAD_BOTTOM);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Séparateurs de voie
    ctx.strokeStyle = LANE_CLR;
    ctx.lineWidth = 2;
    ctx.setLineDash([20, 20]);
    for (let i = 1; i < LANE_COUNT; i++) {
      const y = ROAD_TOP + i * LANE_H;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Lignes de marquage qui défilent
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    roadLines.forEach(line => {
      ctx.beginPath();
      ctx.moveTo(line.x, ROAD_TOP);
      ctx.lineTo(line.x, ROAD_BOTTOM);
      ctx.stroke();
    });
  }

  function updateRoadLines() {
    const spd = getSpeed();
    roadLines.forEach(line => {
      line.x -= spd * 0.5;
      if (line.x < -20) line.x += canvas.width + 40;
    });
  }

  // ---- DESSIN DÉCOR ----
  function drawBackground() {
    // Ciel
    const sky = ctx.createLinearGradient(0, 0, 0, ROAD_TOP);
    sky.addColorStop(0, '#020610');
    sky.addColorStop(1, '#050A14');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, ROAD_TOP);

    // Étoiles
    stars.forEach(s => {
      ctx.globalAlpha = s.opacity;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Sol
    ctx.fillStyle = '#030810';
    ctx.fillRect(0, ROAD_BOTTOM, canvas.width, canvas.height - ROAD_BOTTOM);

    // Glows décoratifs
    const gTop = ctx.createRadialGradient(canvas.width / 2, ROAD_TOP, 0, canvas.width / 2, ROAD_TOP, 200);
    gTop.addColorStop(0, 'rgba(0,144,255,0.06)');
    gTop.addColorStop(1, 'transparent');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // ---- ÉCRANS ----
  function drawIdle() {
    drawBackground();
    drawRoad();

    // Panneau central
    ctx.fillStyle = 'rgba(5,10,20,0.85)';
    ctx.beginPath();
    ctx.roundRect(canvas.width / 2 - 200, canvas.height / 2 - 90, 400, 180, 14);
    ctx.fill();

    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 2;
    ctx.shadowColor = BLUE;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(canvas.width / 2 - 200, canvas.height / 2 - 90, 400, 180, 14);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = PINK;
    ctx.font = 'bold 13px Arial';
    ctx.textAlign = 'center';
    ctx.letterSpacing = '4px';
    ctx.fillText('ALPINE F1 TEAM', canvas.width / 2, canvas.height / 2 - 50);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px Arial';
    ctx.fillText('PILOTE ALPINE', canvas.width / 2, canvas.height / 2 - 10);

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '13px Arial';
    ctx.fillText('Évite les autres voitures et bats ton record !', canvas.width / 2, canvas.height / 2 + 25);

    ctx.fillStyle = BLUE;
    ctx.font = 'bold 14px Arial';
    ctx.fillText('Appuie sur DÉMARRER pour jouer', canvas.width / 2, canvas.height / 2 + 60);
  }

  function drawOver() {
    drawBackground();
    drawRoad();

    ctx.fillStyle = 'rgba(5,10,20,0.9)';
    ctx.beginPath();
    ctx.roundRect(canvas.width / 2 - 220, canvas.height / 2 - 110, 440, 220, 14);
    ctx.fill();

    ctx.strokeStyle = PINK;
    ctx.lineWidth = 2;
    ctx.shadowColor = PINK;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(canvas.width / 2 - 220, canvas.height / 2 - 110, 440, 220, 14);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = PINK;
    ctx.font = 'bold 32px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('CRASH !', canvas.width / 2, canvas.height / 2 - 55);

    ctx.fillStyle = '#fff';
    ctx.font = '16px Arial';
    ctx.fillText(`Score : ${score}`, canvas.width / 2, canvas.height / 2 - 15);

    if (score >= bestScore) {
      ctx.fillStyle = '#FFD700';
      ctx.font = 'bold 14px Arial';
      ctx.fillText('Nouveau record !', canvas.width / 2, canvas.height / 2 + 20);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '13px Arial';
      ctx.fillText(`Meilleur : ${bestScore}`, canvas.width / 2, canvas.height / 2 + 20);
    }

    ctx.fillStyle = BLUE;
    ctx.font = 'bold 14px Arial';
    ctx.fillText('Appuie sur DÉMARRER pour rejouer', canvas.width / 2, canvas.height / 2 + 60);

    // Petite voiture crashée (inclinée)
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2 + 90);
    ctx.rotate(0.3);
    ctx.globalAlpha = 0.5;
    const gr = ctx.createLinearGradient(-30, -10, 30, 10);
    gr.addColorStop(0, BLUE);
    gr.addColorStop(1, PINK);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.roundRect(-30, -10, 60, 20, 4);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(5,10,20,0.7)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 36px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSE', canvas.width / 2, canvas.height / 2);

    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '14px Arial';
    ctx.fillText('Appuie sur espace pour reprendre', canvas.width / 2, canvas.height / 2 + 36);
  }

  // ---- HUD NIVEAU ----
  function drawHUD() {
    const lvl = getLevel();
    ctx.fillStyle = DARK_CARD;
    ctx.beginPath();
    ctx.roundRect(canvas.width - 90, ROAD_TOP + 8, 80, 24, 4);
    ctx.fill();

    const barW = 76 * Math.min(score / (lvl * (lvl === 4 ? 2000 : 300)), 1);
    const barGrad = ctx.createLinearGradient(canvas.width - 90 + 2, 0, canvas.width - 90 + 2 + barW, 0);
    barGrad.addColorStop(0, BLUE);
    barGrad.addColorStop(1, PINK);
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(canvas.width - 90 + 2, ROAD_TOP + 10, barW, 20, 3);
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`NVL ${lvl}`, canvas.width - 50, ROAD_TOP + 25);
  }

  // ---- BOUCLE PRINCIPALE ----
  function loop() {
    if (state !== 'playing') return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground();
    drawRoad();

    // Mise à jour
    frame++;
    speed = getSpeed();
    updateRoadLines();
    addParticles();

    // Score & niveau
    score += 1;
    const newLvl = getLevel();
    if (newLvl !== level) {
      level = newLvl;
      levelEl.textContent = level;
    }
    scoreEl.textContent = score;
    if (score > bestScore) {
      bestScore = score;
      bestEl.textContent = bestScore;
    }

    // Spawn obstacles
    const spawnRate = Math.max(40, 90 - level * 12);
    if (frame % spawnRate === 0) spawnObstacle();

    // Déplacer obstacles
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.x -= speed;
      if (obs.x < -100) { obstacles.splice(i, 1); continue; }
      drawObstacle(obs);

      // Collision (AABB simple)
      const pw = PLAYER.w - 10, ph = PLAYER.h - 10;
      const px1 = PLAYER.x - pw / 2, px2 = PLAYER.x + pw / 2;
      const py1 = PLAYER.y - ph / 2, py2 = PLAYER.y + ph / 2;

      const ow = obs.w - 14, oh = obs.h - 10;
      const ox1 = obs.x - ow / 2, ox2 = obs.x + ow / 2;
      const oy1 = laneY(obs.lane) - oh / 2, oy2 = laneY(obs.lane) + oh / 2;

      if (px2 > ox1 && px1 < ox2 && py2 > oy1 && py1 < oy2) {
        gameOver();
        return;
      }
    }

    // Particules
    updateParticles();

    // Joueur
    drawPlayer();
    drawHUD();

    raf = requestAnimationFrame(loop);
  }

  // ---- CONTRÔLES ----
  function moveUp()   { if (laneIndex > 0) laneIndex--; }
  function moveDown() { if (laneIndex < LANE_COUNT - 1) laneIndex++; }

  document.addEventListener('keydown', e => {
    if (state === 'playing') {
      if (e.key === 'ArrowUp'   || e.key === 'w' || e.key === 'W') { e.preventDefault(); moveUp(); }
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); moveDown(); }
      if (e.key === ' ') { e.preventDefault(); togglePause(); }
    } else if (state === 'paused') {
      if (e.key === ' ') { e.preventDefault(); togglePause(); }
    }
  });

  // Tactile / clic canvas pour changer de voie
  canvas.addEventListener('click', e => {
    if (state !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const relY = y / rect.height * canvas.height;
    if (relY < canvas.height / 2) moveUp();
    else moveDown();
  });

  // ---- ACTIONS ----
  function startGame() {
    score      = 0;
    level      = 1;
    frame      = 0;
    laneIndex  = 1;
    obstacles.length = 0;
    particles.length = 0;
    scoreEl.textContent = '0';
    levelEl.textContent = '1';
    state = 'playing';
    startBtn.textContent = 'Recommencer';
    if (raf) cancelAnimationFrame(raf);
    loop();
  }

  function gameOver() {
    state = 'over';
    if (raf) cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawOver();
    startBtn.textContent = 'Rejouer';
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      if (raf) cancelAnimationFrame(raf);
      drawPaused();
    } else if (state === 'paused') {
      state = 'playing';
      loop();
    }
  }

  startBtn.addEventListener('click', startGame);

  // ---- INIT ----
  drawIdle();
})();
