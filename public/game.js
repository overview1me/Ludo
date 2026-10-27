// ═══════════════════════════════════════════════════════════
//  Ludo Multiplayer – Client Engine & High-Res Renderer
// ═══════════════════════════════════════════════════════════

const socket = io();

// ─── Sound System (Synthesized Web Audio API) ─────────────────
let audioCtx = null;
let soundEnabled = true;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
}

function playSound(type) {
  if (!soundEnabled) return;
  try {
    initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'dice') {
      // Dice rattle
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.1);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.2);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);
      osc.start(t);
      osc.stop(t + 0.25);
    } else if (type === 'move') {
      // Token tap
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.08);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
      osc.start(t);
      osc.stop(t + 0.1);
    } else if (type === 'capture') {
      // Capture whoosh
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(480, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.25);
      gain.gain.setValueAtTime(0.35, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);
      osc.start(t);
      osc.stop(t + 0.25);
    } else if (type === 'win') {
      // Victory fanfare
      const notes = [261.63, 329.63, 392.00, 523.25];
      notes.forEach((freq, idx) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.connect(g);
        g.connect(audioCtx.destination);
        o.frequency.setValueAtTime(freq, t + idx * 0.12);
        g.gain.setValueAtTime(0.25, t + idx * 0.12);
        g.gain.exponentialRampToValueAtTime(0.01, t + idx * 0.12 + 0.25);
        o.start(t + idx * 0.12);
        o.stop(t + idx * 0.12 + 0.25);
      });
    }
  } catch (e) {
    // Audio context not allowed or failed
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('soundToggleBtn').textContent = soundEnabled ? '🔊' : '🔇';
}

// ─── Colors & Board Geometry ─────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#e74c3c', light: '#fadbd8', dark: '#c0392b', name: 'Red' },
  green:  { hex: '#27ae60', light: '#d5f5e3', dark: '#1e8449', name: 'Green' },
  yellow: { hex: '#f1c40f', light: '#fef5d4', dark: '#d68910', name: 'Yellow' },
  blue:   { hex: '#2980b9', light: '#d4e6f1', dark: '#1f618d', name: 'Blue' }
};

// 52-cell clockwise outer track [col, row] on 15×15 grid
const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],                     // 0-4
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],               // 5-10
  [7,0],[8,0],                                        // 11-12
  [8,1],[8,2],[8,3],[8,4],[8,5],                     // 13-17
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],          // 18-23
  [14,7],[14,8],                                      // 24-25
  [13,8],[12,8],[11,8],[10,8],[9,8],                 // 26-30
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],          // 31-36
  [7,14],[6,14],                                      // 37-38
  [6,13],[6,12],[6,11],[6,10],[6,9],                 // 39-43
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],               // 44-49
  [0,7],[0,6]                                         // 50-51
];

// Home columns (5 cells each, leading into center)
const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9]]
};

// Centers of the 4 home token seats in each home base quadrant
const HOME_BASES = {
  red:    [[1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2]],
  green:  [[10.8, 1.8], [13.2, 1.8], [10.8, 4.2], [13.2, 4.2]],
  yellow: [[10.8, 10.8], [13.2, 10.8], [10.8, 13.2], [13.2, 13.2]],
  blue:   [[1.8, 10.8], [4.2, 10.8], [1.8, 13.2], [4.2, 13.2]]
};

const SAFE_POSITIONS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const START_POSITIONS = { red: 0, green: 13, yellow: 26, blue: 39 };

// ─── State ───────────────────────────────────────────────────
let myId = null;
let roomCode = null;
let players = [];
let tokens = {};
let currentPlayerIndex = 0;
let diceValue = null;
let validMoves = [];
let isMyTurn = false;
let gameStarted = false;

// High-DPI Canvas
const canvas = document.getElementById('boardCanvas');
const ctx = canvas.getContext('2d');
let cellSize = 40;
let boardPx = 600;

// ─── Screen Switcher & Helpers ──────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showError(msg) {
  const el = document.getElementById('landingError');
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 4500);
}

function setMessage(msg) {
  document.getElementById('gameMessage').textContent = msg;
}

function getMyPlayer() {
  return players.find(p => p.id === myId);
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// ─── Screen Actions ──────────────────────────────────────────
function createRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim();
  socket.emit('createRoom', { playerName: name || 'Host' });
}

function joinRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim();
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!code) { showError('Please enter a 5-letter room code.'); return; }
  socket.emit('joinRoom', { roomCode: code, playerName: name || 'Player' });
}

function addBot() {
  socket.emit('addBot');
}

function removeBot() {
  socket.emit('removeBot');
}

function startGame() {
  socket.emit('startGame');
}

function rollDice() {
  if (!isMyTurn) return;
  initAudio();
  socket.emit('rollDice');
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg) return;
  socket.emit('chatMessage', { message: msg });
  input.value = '';
}

function copyInviteLink() {
  const url = `${window.location.origin}/?room=${roomCode}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => {
      const btn = document.getElementById('btnCopyLink');
      const orig = btn.innerHTML;
      btn.innerHTML = '✅ Link Copied!';
      setTimeout(() => { btn.innerHTML = orig; }, 2500);
    });
  } else if (navigator.share) {
    navigator.share({
      title: 'Join my Ludo match!',
      text: `Join room ${roomCode} to play Ludo with me!`,
      url
    }).catch(() => {});
  }
}

// ─── Dice Pip Renderer (1-6) ─────────────────────────────────
function renderDiceFace(value) {
  const container = document.getElementById('dicePips');
  container.innerHTML = '';

  const pipPatterns = {
    1: [[2, 2]],
    2: [[1, 3], [3, 1]],
    3: [[1, 3], [2, 2], [3, 1]],
    4: [[1, 1], [1, 3], [3, 1], [3, 3]],
    5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
    6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]]
  };

  const coords = pipPatterns[value] || [[2, 2]];
  coords.forEach(([r, c]) => {
    const pip = document.createElement('span');
    pip.className = 'pip';
    pip.style.gridRow = r;
    pip.style.gridColumn = c;
    container.appendChild(pip);
  });
}

function animateDiceRoll(finalValue, cb) {
  playSound('dice');
  const diceEl = document.getElementById('diceDisplay');
  diceEl.classList.add('rolling');

  let ticks = 0;
  const interval = setInterval(() => {
    const randomVal = Math.floor(Math.random() * 6) + 1;
    renderDiceFace(randomVal);
    ticks++;
    if (ticks >= 8) {
      clearInterval(interval);
      diceEl.classList.remove('rolling');
      renderDiceFace(finalValue);
      if (cb) cb();
    }
  }, 60);
}

// ─── Socket Events ───────────────────────────────────────────
socket.on('roomCreated', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  document.getElementById('hostControls').style.display = 'flex';
  document.getElementById('waitingMsg').style.display = 'none';
  renderLobby();
});

socket.on('roomJoined', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  const isHost = players[0]?.id === myId;
  document.getElementById('hostControls').style.display = isHost ? 'flex' : 'none';
  document.getElementById('waitingMsg').style.display = isHost ? 'none' : 'block';
  renderLobby();
});

socket.on('playerJoined', (data) => {
  players = data.players;
  renderLobby();
  const isHost = players[0]?.id === myId;
  document.getElementById('hostControls').style.display = isHost ? 'flex' : 'none';
  document.getElementById('waitingMsg').style.display = isHost ? 'none' : 'block';
});

socket.on('playerLeft', (data) => {
  players = data.players;
  renderLobby();
  addChat('System', '#999', `${data.leftPlayer} left the lobby.`);
});

socket.on('gameStarted', (data) => {
  players = data.players;
  tokens = data.tokens;
  currentPlayerIndex = data.currentPlayerIndex;
  gameStarted = true;
  diceValue = null;
  validMoves = [];

  showScreen('game');
  document.getElementById('gameRoomCode').textContent = roomCode;

  resizeCanvas();
  updateTurnUI();
  renderBoard();
  renderDiceFace(1);
});

socket.on('diceRolled', (data) => {
  diceValue = data.diceValue;
  animateDiceRoll(data.diceValue, () => {
    renderBoard();
  });
});

socket.on('validMoves', (data) => {
  validMoves = data.moves;
  if (data.autoMove && data.moves.length === 1) {
    setTimeout(() => {
      socket.emit('moveToken', { tokenIndex: data.moves[0].tokenIndex });
      validMoves = [];
    }, 550);
  } else {
    setMessage('Tap a highlighted token to move.');
    renderBoard();
  }
});

socket.on('tokenMoved', (data) => {
  tokens = data.tokens;
  validMoves = [];
  playSound('move');
  renderBoard();
  renderGamePlayerList();
});

socket.on('tokenCaptured', (data) => {
  playSound('capture');
  addChat('System', '#ff4757', `⚔️ ${capitalize(data.byColor)} captured ${capitalize(data.capturedColor)}!`);
});

socket.on('turnChanged', (data) => {
  currentPlayerIndex = data.currentPlayerIndex;
  diceValue = null;
  validMoves = [];
  updateTurnUI();
  renderBoard();
});

socket.on('extraTurn', (data) => {
  diceValue = null;
  validMoves = [];
  setMessage(`🎯 ${data.reason}`);
  updateTurnUI();
  renderBoard();
});

socket.on('noMoves', (data) => {
  setMessage(`⚠️ ${capitalize(data.playerColor)} has no valid moves.`);
});

socket.on('turnLost', (data) => {
  setMessage(`❌ ${data.reason}`);
});

socket.on('playerFinished', (data) => {
  playSound('win');
  const medals = ['🥇', '🥈', '🥉', '🏅'];
  const medal = medals[data.rank - 1] || '🏅';
  addChat('System', '#2ed573', `${medal} ${data.playerName} has finished in ${data.rank}${getOrdinal(data.rank)} place!`);
  setMessage(`${medal} ${data.playerName} reached Home!`);
});

socket.on('gameOver', (data) => {
  playSound('win');
  showGameOver(data);
});

socket.on('playerDisconnected', (data) => {
  players = data.players;
  addChat('System', '#ffa502', `${data.playerName} disconnected.`);
  renderGamePlayerList();
});

socket.on('chatMessage', (data) => {
  addChat(data.playerName, COLORS[data.playerColor]?.hex || '#fff', data.message);
});

socket.on('error', (data) => {
  if (gameStarted) setMessage(`⚠️ ${data.message}`);
  else showError(data.message);
});

// ─── UI Renderers ────────────────────────────────────────────
function renderLobby() {
  document.getElementById('playerCount').textContent = players.length;
  const list = document.getElementById('playerList');
  list.innerHTML = players.map((p, idx) => `
    <div class="player-item">
      <div class="player-dot" style="background:${COLORS[p.color].hex}; color:${COLORS[p.color].hex}"></div>
      <span class="player-name">
        ${escapeHtml(p.name)} ${p.id === myId ? '(You)' : ''}
      </span>
      <span class="player-tag" style="background:${COLORS[p.color].hex}33; color:${COLORS[p.color].hex}">
        ${COLORS[p.color].name}
      </span>
      ${idx === 0 ? '<span class="player-tag">Host</span>' : ''}
    </div>
  `).join('');

  // Host buttons state
  const addBotBtn = document.getElementById('btnAddBot');
  const startBtn = document.getElementById('btnStart');
  if (addBotBtn) addBotBtn.disabled = players.length >= 4;
  if (startBtn) startBtn.disabled = players.length < 2;
}

function updateTurnUI() {
  const cp = players[currentPlayerIndex];
  if (!cp) return;
  isMyTurn = cp.id === myId;

  const banner = document.getElementById('turnBanner');
  banner.innerHTML = isMyTurn
    ? `<span style="color:${COLORS[cp.color].hex}">🎯 Your Turn (${COLORS[cp.color].name})</span>`
    : `<span style="color:${COLORS[cp.color].hex}">⏳ ${escapeHtml(cp.name)}'s turn</span>`;

  const btnRoll = document.getElementById('btnRoll');
  btnRoll.disabled = !isMyTurn;
  btnRoll.textContent = isMyTurn ? '🎲 Roll Dice' : 'Waiting...';

  if (isMyTurn && !diceValue) {
    setMessage('Roll the dice to move!');
  }

  renderGamePlayerList();
}

function renderGamePlayerList() {
  const container = document.getElementById('gamePlayerList');
  container.innerHTML = players.map((p, idx) => {
    const isCurrent = idx === currentPlayerIndex;
    const finishedCount = tokens[p.color]?.filter(t => t.state === 'finished').length || 0;
    const dcText = p.disconnected ? ' (DC)' : '';
    return `
      <div class="game-player-item ${isCurrent ? 'current-turn' : ''}">
        <div class="player-dot" style="background:${COLORS[p.color].hex}; color:${COLORS[p.color].hex}"></div>
        <span class="player-name">${escapeHtml(p.name)}${dcText}</span>
        <span class="tokens-info">${finishedCount}/4 🏠</span>
      </div>
    `;
  }).join('');
}

function addChat(sender, color, msg) {
  const box = document.getElementById('chatMessages');
  const p = document.createElement('p');
  p.innerHTML = `<strong style="color:${color}">${escapeHtml(sender)}:</strong> ${escapeHtml(msg)}`;
  box.appendChild(p);
  box.scrollTop = box.scrollHeight;
}

function showGameOver(data) {
  const medals = ['🥇', '🥈', '🥉', '🏅'];
  const list = document.getElementById('gameOverResults');
  list.innerHTML = data.winners.map((color, idx) => {
    const p = data.players.find(x => x.color === color);
    return `
      <div class="rank-item">
        <span class="rank-medal">${medals[idx] || '🏅'}</span>
        <strong style="color:${COLORS[color].hex}">${escapeHtml(p?.name || color)}</strong>
        <span style="color:var(--text-muted); margin-left:auto">${COLORS[color].name}</span>
      </div>
    `;
  }).join('');
  document.getElementById('gameOverOverlay').style.display = 'flex';
}

function getOrdinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

// ═══════════════════════════════════════════════════════════
//  High-Resolution Canvas Board Rendering
// ═══════════════════════════════════════════════════════════

function resizeCanvas() {
  const wrapper = document.querySelector('.board-wrapper');
  if (!wrapper) return;
  const availWidth = wrapper.clientWidth - 24;
  const availHeight = window.innerHeight * 0.72;
  const maxPx = Math.min(availWidth, availHeight, 660);

  cellSize = Math.floor(Math.max(maxPx, 300) / 15);
  boardPx = 15 * cellSize;

  // High-DPI support (Retina / Mobile)
  const dpr = window.devicePixelRatio || 1;
  canvas.width = boardPx * dpr;
  canvas.height = boardPx * dpr;
  canvas.style.width = boardPx + 'px';
  canvas.style.height = boardPx + 'px';

  ctx.resetTransform?.();
  ctx.scale(dpr, dpr);

  renderBoard();
}

window.addEventListener('resize', () => { if (gameStarted) resizeCanvas(); });

function renderBoard() {
  if (!gameStarted) return;
  const cs = cellSize;

  // Board base background
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, boardPx, boardPx);

  // 1. Draw 4 Home Base Quadrants
  drawHomeBase('red',    0, 0);
  drawHomeBase('green',  9, 0);
  drawHomeBase('blue',   0, 9);
  drawHomeBase('yellow', 9, 9);

  // 2. Draw 52 Perimeter Track Cells
  for (let i = 0; i < TRACK.length; i++) {
    const [c, r] = TRACK[i];
    const isSafe = SAFE_POSITIONS.has(i);

    let fill = '#ffffff';
    let borderColor = '#cbd5e1';

    // Color starting square of each color
    for (const clr of COLOR_ORDER) {
      if (START_POSITIONS[clr] === i) {
        fill = COLORS[clr].light;
        borderColor = COLORS[clr].hex;
      }
    }

    drawTrackCell(c, r, fill, borderColor);

    // Stars on safe cells
    if (isSafe && !Object.values(START_POSITIONS).includes(i)) {
      drawStar(c * cs + cs / 2, r * cs + cs / 2, cs * 0.28, '#f59e0b');
    }

    // Direction arrows on start squares
    for (const clr of COLOR_ORDER) {
      if (START_POSITIONS[clr] === i) {
        drawDirectionArrow(c, r, clr);
      }
    }
  }

  // 3. Draw Home Run Columns (5 colored cells each)
  for (const clr of COLOR_ORDER) {
    const path = HOME_PATHS[clr];
    for (let i = 0; i < path.length; i++) {
      const [c, r] = path[i];
      drawTrackCell(c, r, COLORS[clr].hex, COLORS[clr].dark);
      // Subtle inner glow
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(c * cs + 2, r * cs + 2, cs - 4, cs - 4);
    }
  }

  // 4. Draw Center Triangle Arena (Home Base Triangle)
  drawCenterArea();

  // 5. Draw Valid Move Glowing Indicators
  if (validMoves.length > 0 && isMyTurn) {
    const myColor = getMyPlayer()?.color;
    for (const move of validMoves) {
      const targetPos = getMoveTargetPixel(move, myColor);
      if (targetPos) {
        ctx.beginPath();
        ctx.arc(targetPos.x, targetPos.y, cs * 0.44, 0, Math.PI * 2);
        ctx.strokeStyle = '#ff4757';
        ctx.lineWidth = 3;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // 6. Draw All Player Tokens
  for (const clr of COLOR_ORDER) {
    if (tokens[clr]) drawTokensForColor(clr);
  }
}

function drawTrackCell(col, row, fill, border) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
}

function drawHomeBase(color, startCol, startRow) {
  const cs = cellSize;
  const x = startCol * cs, y = startRow * cs;
  const size = 6 * cs;

  // Outer Colored Box
  ctx.fillStyle = COLORS[color].hex;
  ctx.fillRect(x, y, size, size);

  // Inner White Pad
  const inset = cs * 0.75;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 14);
  ctx.fill();

  // 4 Token Seats (Circles)
  const seats = HOME_BASES[color];
  seats.forEach(([sc, sr]) => {
    const sx = sc * cs, sy = sr * cs;
    // Outer colored ring
    ctx.beginPath();
    ctx.arc(sx, sy, cs * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = COLORS[color].light;
    ctx.fill();
    ctx.strokeStyle = COLORS[color].hex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Inner center dot
    ctx.beginPath();
    ctx.arc(sx, sy, cs * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = COLORS[color].hex;
    ctx.fill();
  });
}

function drawCenterArea() {
  const cs = cellSize;
  const cx = 7.5 * cs, cy = 7.5 * cs;
  const half = 1.5 * cs;

  // 4 Center Colored Triangles
  const triOrder = ['red', 'green', 'yellow', 'blue'];
  const angles = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];

  for (let i = 0; i < 4; i++) {
    const clr = triOrder[i];
    const angle = angles[i];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-half, -half);
    ctx.lineTo(half, -half);
    ctx.closePath();
    ctx.fillStyle = COLORS[clr].hex;
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  // Golden Trophy Circle in Center
  ctx.beginPath();
  ctx.arc(cx, cy, cs * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `${Math.floor(cs * 0.45)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', cx, cy + 1);
}

function drawToken(px, py, color, index, isHighlighted) {
  const cs = cellSize;
  const r = cs * 0.36;

  // Drop Shadow
  ctx.beginPath();
  ctx.arc(px, py + 2.5, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fill();

  // Token Outer Rim
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = COLORS[color].dark;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Token Inner Dome
  ctx.beginPath();
  ctx.arc(px, py, r * 0.82, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(px - r * 0.25, py - r * 0.25, r * 0.1, px, py, r * 0.8);
  grad.addColorStop(0, lighten(COLORS[color].hex, 40));
  grad.addColorStop(1, COLORS[color].hex);
  ctx.fillStyle = grad;
  ctx.fill();

  // Token Number
  ctx.fillStyle = color === 'yellow' ? '#1e293b' : '#ffffff';
  ctx.font = `bold ${Math.floor(cs * 0.28)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((index + 1).toString(), px, py + 0.5);

  // Animated Glowing Pulsing Ring if selectable
  if (isHighlighted) {
    ctx.beginPath();
    ctx.arc(px, py, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff4757';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
}

function drawTokensForColor(color) {
  const cs = cellSize;
  const toks = tokens[color];
  if (!toks) return;

  const myColor = getMyPlayer()?.color;
  const isMine = isMyTurn && myColor === color;

  // 1. Draw Home Base Tokens
  const bases = HOME_BASES[color];
  for (let i = 0; i < 4; i++) {
    if (toks[i].state === 'home') {
      const px = bases[i][0] * cs;
      const py = bases[i][1] * cs;
      const canMove = isMine && validMoves.some(m => m.tokenIndex === i);
      drawToken(px, py, color, i, canMove);
    }
  }

  // 2. Draw Active & Home-Column Tokens (with Stacking Support)
  const posGroups = {};
  for (let i = 0; i < 4; i++) {
    const t = toks[i];
    if (t.state === 'active') {
      const key = `track_${t.trackPos}`;
      if (!posGroups[key]) posGroups[key] = [];
      posGroups[key].push(i);
    } else if (t.state === 'homeColumn') {
      const key = `home_${color}_${t.homePos}`;
      if (!posGroups[key]) posGroups[key] = [];
      posGroups[key].push(i);
    }
  }

  for (const [key, indices] of Object.entries(posGroups)) {
    let bx, by;
    if (key.startsWith('track_')) {
      const pos = parseInt(key.split('_')[1]);
      const [c, r] = TRACK[pos];
      bx = c * cs + cs / 2;
      by = r * cs + cs / 2;
    } else {
      const parts = key.split('_');
      const clr = parts[1];
      const hpos = parseInt(parts[2]);
      const [c, r] = HOME_PATHS[clr][hpos];
      bx = c * cs + cs / 2;
      by = r * cs + cs / 2;
    }

    if (indices.length === 1) {
      const ti = indices[0];
      const canMove = isMine && validMoves.some(m => m.tokenIndex === ti);
      drawToken(bx, by, color, ti, canMove);
    } else {
      // Multiple tokens on same square -> stack with offsets
      const offsets = [[-5, -5], [5, -5], [-5, 5], [5, 5]];
      indices.forEach((ti, j) => {
        const canMove = isMine && validMoves.some(m => m.tokenIndex === ti);
        const ox = offsets[j % 4][0];
        const oy = offsets[j % 4][1];
        drawToken(bx + ox, by + oy, color, ti, canMove);
      });
    }
  }
}

function getMoveTargetPixel(move, myColor) {
  const cs = cellSize;
  if (move.type === 'enter' || move.type === 'move') {
    const [c, r] = TRACK[move.targetTrackPos];
    return { x: c * cs + cs / 2, y: r * cs + cs / 2 };
  } else if (move.type === 'enterHome' || move.type === 'homeMove') {
    const [c, r] = HOME_PATHS[myColor][move.homePos];
    return { x: c * cs + cs / 2, y: r * cs + cs / 2 };
  } else if (move.type === 'finish') {
    return { x: 7.5 * cs, y: 7.5 * cs };
  }
  return null;
}

function drawStar(cx, cy, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawDirectionArrow(col, row, clr) {
  const cs = cellSize;
  const cx = col * cs + cs / 2;
  const cy = row * cs + cs / 2;
  ctx.fillStyle = COLORS[clr].dark;
  ctx.font = `bold ${Math.floor(cs * 0.34)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Arrow orientation based on arm
  const symbols = { red: '▶', green: '▼', yellow: '◀', blue: '▲' };
  ctx.fillText(symbols[clr] || '▶', cx, cy);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function lighten(hex, percent) {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, (num >> 16) + percent);
  const g = Math.min(255, ((num >> 8) & 0x00FF) + percent);
  const b = Math.min(255, (num & 0x0000FF) + percent);
  return `rgb(${r},${g},${b})`;
}

// ═══════════════════════════════════════════════════════════
//  Input Handling (Click & Mobile Touch)
// ═══════════════════════════════════════════════════════════

function handleCanvasTap(clientX, clientY) {
  if (!isMyTurn || validMoves.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const scale = boardPx / rect.width;
  const mx = (clientX - rect.left) * scale;
  const my = (clientY - rect.top) * scale;
  const cs = cellSize;

  const myColor = getMyPlayer()?.color;
  if (!myColor || !tokens[myColor]) return;

  let clickedTokenIndex = -1;
  let minDist = Infinity;
  const hitRadius = Math.max(cs * 0.65, 26); // Generous touch target

  for (const move of validMoves) {
    const ti = move.tokenIndex;
    const tok = tokens[myColor][ti];
    let px, py;

    if (tok.state === 'home') {
      const base = HOME_BASES[myColor][ti];
      px = base[0] * cs;
      py = base[1] * cs;
    } else if (tok.state === 'active') {
      const [c, r] = TRACK[tok.trackPos];
      px = c * cs + cs / 2;
      py = r * cs + cs / 2;
    } else if (tok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[myColor][tok.homePos];
      px = c * cs + cs / 2;
      py = r * cs + cs / 2;
    } else {
      continue;
    }

    const dist = Math.hypot(mx - px, my - py);
    if (dist < hitRadius && dist < minDist) {
      minDist = dist;
      clickedTokenIndex = ti;
    }
  }

  if (clickedTokenIndex >= 0) {
    socket.emit('moveToken', { tokenIndex: clickedTokenIndex });
    validMoves = [];
    setMessage('');
  }
}

canvas.addEventListener('click', (e) => {
  handleCanvasTap(e.clientX, e.clientY);
});

canvas.addEventListener('touchstart', (e) => {
  if (e.touches.length > 0) {
    handleCanvasTap(e.touches[0].clientX, e.touches[0].clientY);
  }
}, { passive: true });

// ─── Initialization ──────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  // Check if room code was passed in URL query param: ?room=ABC12
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  if (roomParam) {
    const input = document.getElementById('roomCodeInput');
    if (input) {
      input.value = roomParam.toUpperCase().trim();
      document.getElementById('playerName').focus();
    }
  }
});
