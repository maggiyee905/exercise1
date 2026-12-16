'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreLabel = document.getElementById('score');
const healthLabel = document.getElementById('health');
const statusLabel = document.getElementById('status');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const startButton = document.getElementById('startButton');
const pauseButton = document.getElementById('pauseButton');
const restartButton = document.getElementById('restartButton');
const muteButton = document.getElementById('muteButton');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const keys = new Set();
const gameKeys = new Set(['ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyD', 'KeyP']);

let player, bullets, enemies, particles, stars, score, elapsed, spawnTimer, fireTimer;
let state = 'ready';
let lastTime = 0;
let muted = false;
let audioContext = null;

function makeStars() {
  return Array.from({ length: 95 }, () => ({
    x: Math.random() * WIDTH, y: Math.random() * HEIGHT,
    radius: Math.random() * 1.5 + 0.35, speed: Math.random() * 18 + 8
  }));
}

function updateHud() {
  scoreLabel.textContent = `Score: ${score}`;
  healthLabel.textContent = `Health: ${'♥ '.repeat(player.health)}${'♡ '.repeat(3 - player.health)}`.trim();
  statusLabel.textContent = { ready: 'Ready to launch', playing: 'Playing', paused: 'Paused', over: 'Game Over' }[state];
  pauseButton.disabled = state === 'ready' || state === 'over';
  pauseButton.textContent = state === 'paused' ? 'Resume' : 'Pause';
}

function reset() {
  player = { x: WIDTH / 2, y: HEIGHT - 58, w: 42, h: 38, speed: 350, health: 3, invulnerable: 0 };
  bullets = [];
  enemies = [];
  particles = [];
  stars = makeStars();
  score = 0;
  elapsed = 0;
  spawnTimer = 0.9;
  fireTimer = 0;
  keys.clear();
  state = 'ready';
  updateHud();
}

function showOverlay(title, text, buttonText) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startButton.textContent = buttonText;
  overlay.classList.remove('hidden');
}

function startGame() {
  reset();
  state = 'playing';
  overlay.classList.add('hidden');
  updateHud();
  unlockAudio();
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    keys.clear();
    showOverlay('Paused', 'Take a breather. Your game is waiting.', 'Resume Game');
  } else if (state === 'paused') {
    state = 'playing';
    overlay.classList.add('hidden');
    keys.clear();
    unlockAudio();
  }
  updateHud();
}

function gameOver() {
  state = 'over';
  keys.clear();
  showOverlay('Game Over', `Final score: ${score}. Ready for another flight?`, 'Restart Game');
  updateHud();
}

function unlockAudio() {
  if (muted) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioContext) audioContext = new AudioCtor();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch (_) { /* Gameplay works even if audio is unavailable. */ }
}

function sound(type) {
  if (muted || !audioContext || audioContext.state !== 'running') return;
  try {
    const now = audioContext.currentTime;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.connect(gain);
    gain.connect(audioContext.destination);
    osc.type = type === 'shoot' ? 'square' : 'sawtooth';
    const startFreq = type === 'shoot' ? 680 : 220;
    const endFreq = type === 'shoot' ? 280 : 55;
    const duration = type === 'shoot' ? 0.075 : 0.24;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(type === 'shoot' ? 0.035 : 0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch (_) { /* Audio failure must never stop the game. */ }
}

function overlaps(a, b) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w &&
         Math.abs(a.y - b.y) * 2 < a.h + b.h;
}

// Swept vertical collision prevents fast bullets passing through an enemy between frames.
function bulletHitsEnemy(bullet, enemy) {
  const horizontal = Math.abs(bullet.x - enemy.x) * 2 < bullet.w + enemy.w;
  const top = Math.min(bullet.previousY, bullet.y) - bullet.h / 2;
  const bottom = Math.max(bullet.previousY, bullet.y) + bullet.h / 2;
  return horizontal && top < enemy.y + enemy.h / 2 && bottom > enemy.y - enemy.h / 2;
}

function explode(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 45 + Math.random() * 145;
    const life = 0.25 + Math.random() * 0.35;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life, maxLife: life, radius: 2 + Math.random() * 3, color });
  }
}

function damagePlayer() {
  if (player.invulnerable > 0) return;
  player.health--;
  player.invulnerable = 1.4;
  explode(player.x, player.y, '#4be1d0', 22);
  sound('explode');
  if (player.health <= 0) gameOver();
  else updateHud();
}

function update(dt) {
  if (state !== 'playing') return;
  elapsed += dt;
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  for (const star of stars) {
    star.y += star.speed * dt;
    if (star.y > HEIGHT) { star.y = 0; star.x = Math.random() * WIDTH; }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  player.x += (Number(right) - Number(left)) * player.speed * dt;
  player.x = Math.max(player.w / 2, Math.min(WIDTH - player.w / 2, player.x));

  fireTimer -= dt;
  if (keys.has('Space') && fireTimer <= 0) {
    const y = player.y - player.h / 2;
    bullets.push({ x: player.x, y, previousY: y, w: 6, h: 18 });
    fireTimer = 0.19;
    sound('shoot');
  }

  // Difficulty reaches its maximum after about 90 seconds.
  const difficulty = Math.min(elapsed / 90, 1);
  const spawnInterval = 1.25 - 0.7 * difficulty;
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    const w = 38;
    enemies.push({ x: w / 2 + Math.random() * (WIDTH - w), y: -25,
      w, h: 34, speed: (75 + Math.random() * 35) * (1 + difficulty * 0.9) });
    spawnTimer += spawnInterval * (0.85 + Math.random() * 0.3);
  }

  for (const bullet of bullets) {
    bullet.previousY = bullet.y;
    bullet.y -= 540 * dt;
  }
  for (const enemy of enemies) enemy.y += enemy.speed * dt;

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    if (bullet.y + bullet.h / 2 < 0) { bullets.splice(i, 1); continue; }
    for (let j = enemies.length - 1; j >= 0; j--) {
      if (bulletHitsEnemy(bullet, enemies[j])) {
        explode(enemies[j].x, enemies[j].y, '#ff8c73');
        enemies.splice(j, 1);
        bullets.splice(i, 1);
        score += 10;
        updateHud();
        sound('explode');
        break;
      }
    }
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (overlaps(player, enemy)) {
      enemies.splice(i, 1);
      if (player.invulnerable <= 0) damagePlayer();
      else explode(enemy.x, enemy.y, '#ff8c73', 8);
      if (state === 'over') return;
    } else if (enemy.y - enemy.h / 2 > HEIGHT) {
      enemies.splice(i, 1);
    }
  }
}

function drawShip(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#4be1d0';
  ctx.beginPath();
  ctx.moveTo(0, -21); ctx.lineTo(21, 17); ctx.lineTo(9, 12);
  ctx.lineTo(-9, 12); ctx.lineTo(-21, 17); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8fbff';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(6, 7); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffb85c';
  ctx.fillRect(-10, 14, 6, 10); ctx.fillRect(4, 14, 6, 10);
  ctx.restore();
}

function drawEnemy(enemy) {
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.fillStyle = '#ff6586';
  ctx.beginPath();
  ctx.moveTo(0, 17); ctx.lineTo(-19, -10); ctx.lineTo(-8, -8);
  ctx.lineTo(0, -16); ctx.lineTo(8, -8); ctx.lineTo(19, -10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd3df';
  ctx.fillRect(-5, -6, 10, 7);
  ctx.restore();
}

function draw() {
  ctx.fillStyle = '#030817';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const star of stars) {
    ctx.fillStyle = 'rgba(205, 225, 255, 0.75)';
    ctx.beginPath(); ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2); ctx.fill();
  }
  for (const bullet of bullets) {
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(bullet.x - bullet.w / 2, bullet.y - bullet.h / 2, bullet.w, bullet.h);
  }
  for (const enemy of enemies) drawEnemy(enemy);
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (!(player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0)) {
    drawShip(player.x, player.y);
  }
}

function frame(now) {
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (event) => {
  if (!gameKeys.has(event.code)) return;
  if (state === 'playing' || state === 'paused') event.preventDefault();
  if (event.code === 'KeyP') {
    if (!event.repeat) togglePause();
    return;
  }
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => { keys.delete(event.code); });
window.addEventListener('blur', () => { keys.clear(); });
startButton.addEventListener('click', () => {
  if (state === 'paused') togglePause();
  else startGame();
});
pauseButton.addEventListener('click', togglePause);
restartButton.addEventListener('click', startGame);
muteButton.addEventListener('click', () => {
  muted = !muted;
  muteButton.textContent = muted ? '🔇 Sound Off' : '🔊 Sound On';
  muteButton.setAttribute('aria-pressed', String(muted));
  if (!muted) unlockAudio();
});
reset();
requestAnimationFrame(frame);
