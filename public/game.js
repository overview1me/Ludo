// ═══════════════════════════════════════════════════════════
//  LUDO ROYALE – MONTE CARLO CASINO HIGH ROLLER ENGINE
// ═══════════════════════════════════════════════════════════

const socket = io();

// ─── Sound System (Web Audio API Synthesizer) ────────────────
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

    if (type === 'dice') {
      // Dice cup rattle & felt roll
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.2);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.24);
      osc.start(t);
      osc.stop(t + 0.24);
    } else if (type === 'chip') {
      // Crisp ceramic casino chip clink
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(audioCtx.destination);
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(1850, t);
      osc1.frequency.exponentialRampToValueAtTime(1200, t + 0.08);
      osc2.frequency.setValueAtTime(2600, t);
      osc2.frequency.exponentialRampToValueAtTime(1600, t + 0.07);
      gain.gain.setValueAtTime(0.35, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.09);
      osc2.stop(t + 0.09);
    } else if (type === 'step') {
      // Token hop on felt
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.06);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.08);
      osc.start(t);
      osc.stop(t + 0.08);
    } else if (type === 'capture') {
      // Bounty strike impact
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(550, t);
      osc.frequency.exponentialRampToValueAtTime(80, t + 0.32);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.32);
      osc.start(t);
      osc.stop(t + 0.32);
    } else if (type === 'tick') {
      // Subtle countdown tick
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.04);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
      osc.start(t);
      osc.stop(t + 0.05);
    } else if (type === 'win') {
      // Casino Jackpot Victory Chimes
      const chords = [
        [523.25, 659.25], // C5, E5
        [587.33, 698.46], // D5, F5
        [659.25, 783.99], // E5, G5
        [783.99, 987.77], // G5, B5
        [1046.50, 1318.51] // C6, E6 (Grand final chord)
      ];
      chords.forEach((chord, i) => {
        chord.forEach(freq => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'triangle';
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.frequency.setValueAtTime(freq, t + i * 0.12);
          gain.gain.setValueAtTime(0.2, t + i * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.005, t + i * 0.12 + 0.35);
          osc.start(t + i * 0.12);
          osc.stop(t + i * 0.12 + 0.35);
        });
      });
    }
  } catch (e) {}
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('soundToggleBtn').innerHTML = soundEnabled
    ? '<span class="btn-icon">🔊</span>'
    : '<span class="btn-icon">🔇</span>';
}

// ─── Player Profile & Persistent Storage ─────────────────────

let playerProfile = {
  id: '',
  username: 'High Roller',
  avatar: '👑',
  vipTier: '🥉 Bronze Bettor',
  coins: 1000,
  stats: {
    gamesPlayed: 0,
    wins: 0,
    captures: 0,
    tokensFinished: 0,
    sixesRolled: 0,
    totalCoinsWon: 0,
    winStreak: 0,
    bestWinStreak: 0
  },
  history: []
};

function getPersistentPlayerId() {
  let pid = localStorage.getItem('ludo_vip_player_id');
  if (!pid) {
    pid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 7);
    localStorage.setItem('ludo_vip_player_id', pid);
  }
  return pid;
}

async function loadPlayerProfile() {
  const pid = getPersistentPlayerId();
  playerProfile.id = pid;

  try {
    const res = await fetch(`/api/profile/${pid}`);
    if (res.ok) {
      const data = await res.json();
      if (data) playerProfile = data;
    }
  } catch (e) {
    console.warn('Using local cached profile');
  }

  updateProfileUI();
}

function updateProfileUI() {
  // Nav
  document.getElementById('navCoinBalance').textContent = Number(playerProfile.coins || 0).toLocaleString();
  document.getElementById('navPlayerName').textContent = playerProfile.username || 'High Roller';
  document.getElementById('navPlayerAvatar').textContent = playerProfile.avatar || '👑';

  // Landing
  document.getElementById('landingChipsCount').textContent = Number(playerProfile.coins || 0).toLocaleString();
  document.getElementById('landingUsernameDisplay').textContent = playerProfile.username || 'High Roller';
  document.getElementById('landingAvatarBadge').textContent = playerProfile.avatar || '👑';
  document.getElementById('landingVipTier').textContent = playerProfile.vipTier || '🥉 Bronze Bettor';
  document.getElementById('playerName').value = playerProfile.username || 'High Roller';

  // Avatar selector state
  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-avatar') === playerProfile.avatar);
  });

  // Modal
  document.getElementById('modalPlayerNameInput').value = playerProfile.username || 'High Roller';
  document.getElementById('modalAvatarDisplay').textContent = playerProfile.avatar || '👑';
  document.getElementById('modalVipTier').textContent = playerProfile.vipTier || '🥉 Bronze Bettor';
  document.getElementById('modalCoinsCount').textContent = Number(playerProfile.coins || 0).toLocaleString();

  // Stats
  const s = playerProfile.stats || {};
  document.getElementById('statGames').textContent = s.gamesPlayed || 0;
  document.getElementById('statWins').textContent = s.wins || 0;
  const rate = s.gamesPlayed ? Math.round((s.wins / s.gamesPlayed) * 100) : 0;
  document.getElementById('statWinRate').textContent = `${rate}%`;
  document.getElementById('statCaptures').textContent = s.captures || 0;
  document.getElementById('statFinished').textContent = s.tokensFinished || 0;
  document.getElementById('statSixes').textContent = s.sixesRolled || 0;

  // History list
  const historyList = document.getElementById('matchHistoryList');
  const countEl = document.getElementById('historyCount');
  const hist = playerProfile.history || [];
  countEl.textContent = `${hist.length} Matches`;

  if (hist.length === 0) {
    historyList.innerHTML = '<p class="empty-history-msg">No matches played yet. Roll your first table!</p>';
  } else {
    historyList.innerHTML = hist.map(m => {
      const d = new Date(m.date);
      const timeStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const rankClass = m.rank === 1 ? 'rank-1' : m.rank === 2 ? 'rank-2' : m.rank === 3 ? 'rank-3' : '';
      const rankText = m.rank === 1 ? '🥇 1st Place' : m.rank === 2 ? '🥈 2nd Place' : m.rank === 3 ? '🥉 3rd Place' : `${m.rank}th Place`;
      return `
        <div class="history-item">
          <div style="display:flex; flex-direction:column; gap:2px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="history-rank-badge ${rankClass}">${rankText}</span>
              <strong style="color:#fff;">Table ${escapeHtml(m.roomCode || '---')}</strong>
            </div>
            <span style="font-size:10px; color:#94a3b8;">${timeStr} · ${m.captures || 0} Bounties · ${m.finished || 0} Pawns Home</span>
          </div>
          <span class="history-coins">+${m.coinsEarned || 0} 🪙</span>
        </div>
      `;
    }).join('');
  }
}

async function selectAvatar(emoji) {
  playerProfile.avatar = emoji;
  updateProfileUI();
  try {
    await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: playerProfile.id, avatar: emoji })
    });
  } catch (e) {}
}

async function saveProfileFromModal() {
  const nameInput = document.getElementById('modalPlayerNameInput');
  const newName = (nameInput.value || 'High Roller').trim().slice(0, 15);
  playerProfile.username = newName;
  updateProfileUI();

  try {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: playerProfile.id, username: newName })
    });
    if (res.ok) {
      closeProfileModal();
      showFloatingCoins(0, 'VIP Profile Saved! ✨');
    }
  } catch (e) {}
}

async function claimHourlyBonus() {
  playSound('chip');
  try {
    const res = await fetch('/api/bonus/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: playerProfile.id })
    });
    const result = await res.json();
    if (result.success) {
      playerProfile.coins = result.newBalance;
      updateProfileUI();
      showFloatingCoins(result.bonusAmount, '🎁 Free Chips Bonus Collected!');
      playSound('win');
    } else {
      showFloatingCoins(0, result.message || 'Bonus not ready yet!');
    }
  } catch (e) {
    showFloatingCoins(0, 'Error claiming bonus');
  }
}

function openProfileModal() {
  initAudio();
  updateProfileUI();
  document.getElementById('profileModal').style.display = 'flex';
}

function closeProfileModal() {
  document.getElementById('profileModal').style.display = 'none';
}

// ─── Floating Coins / Reward Animation ───────────────────────

function showFloatingCoins(amount, label, x, y) {
  const container = document.getElementById('floatingCoinsContainer');
  if (!container) return;

  const el = document.createElement('div');
  el.className = 'floating-coin-popup';

  const posX = x !== undefined ? x : Math.floor(window.innerWidth / 2) - 80;
  const posY = y !== undefined ? y : Math.floor(window.innerHeight / 2) - 30;

  el.style.left = `${posX}px`;
  el.style.top = `${posY}px`;

  el.innerHTML = amount > 0
    ? `<span>🪙</span> <span>+${amount} ${escapeHtml(label || '')}</span>`
    : `<span>✨</span> <span>${escapeHtml(label || '')}</span>`;

  container.appendChild(el);

  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 2300);
}

// ─── Built-in WebRTC Voice Chat ──────────────────────────────

let voiceActive = false;
let isMicMuted = false;
let localVoiceStream = null;
let voiceAudioContext = null;
let voiceAnalyser = null;
let speakingCheckInterval = null;
const peerConnections = new Map(); // socketId -> RTCPeerConnection
const peerAudioElements = new Map(); // socketId -> <audio>
const rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

async function toggleVoiceChat() {
  initAudio();
  if (!voiceActive) {
    await joinVoiceChat();
  } else {
    leaveVoiceChat();
  }
}

async function joinVoiceChat() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('Microphone access requires HTTPS or localhost in your browser.');
      return;
    }

    localVoiceStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    voiceActive = true;
    isMicMuted = false;

    // UI Updates
    document.getElementById('voiceQuickBtn').classList.add('active');
    document.getElementById('voiceQuickLabel').textContent = 'Voice Live';
    document.getElementById('voiceStatusBar').style.display = 'flex';
    document.getElementById('inGameVoiceBtn').classList.add('connected');
    document.getElementById('inGameVoiceText').textContent = 'Voice: On';

    // Start speaking volume monitor
    setupLocalSpeakingDetection();

    // Signal room join
    socket.emit('voiceJoin');
    playSound('chip');
  } catch (err) {
    console.error('Microphone error:', err);
    alert('Microphone permission was denied or not supported. Check browser permissions.');
  }
}

function leaveVoiceChat() {
  if (localVoiceStream) {
    localVoiceStream.getTracks().forEach(t => t.stop());
    localVoiceStream = null;
  }

  if (speakingCheckInterval) {
    clearInterval(speakingCheckInterval);
    speakingCheckInterval = null;
  }

  // Close all peer connections
  peerConnections.forEach((pc) => pc.close());
  peerConnections.clear();

  // Remove audio elements
  peerAudioElements.forEach(audio => {
    if (audio.parentNode) audio.parentNode.removeChild(audio);
  });
  peerAudioElements.clear();

  voiceActive = false;

  // UI Updates
  document.getElementById('voiceQuickBtn').classList.remove('active');
  document.getElementById('voiceQuickLabel').textContent = 'Voice Off';
  document.getElementById('voiceStatusBar').style.display = 'none';
  document.getElementById('inGameVoiceBtn').classList.remove('connected');
  document.getElementById('inGameVoiceText').textContent = 'Join Voice';

  socket.emit('voiceLeave');
}

function toggleMicMute() {
  if (!localVoiceStream) return;
  isMicMuted = !isMicMuted;
  localVoiceStream.getAudioTracks().forEach(t => { t.enabled = !isMicMuted; });

  const icon = document.getElementById('muteMicIcon');
  const label = document.getElementById('muteMicLabel');
  if (icon && label) {
    icon.textContent = isMicMuted ? '🔇' : '🎤';
    label.textContent = isMicMuted ? 'Unmute' : 'Mute';
  }

  socket.emit('voiceMute', { isMuted: isMicMuted });
}

function setupLocalSpeakingDetection() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    voiceAudioContext = new AudioContext();
    const source = voiceAudioContext.createMediaStreamSource(localVoiceStream);
    voiceAnalyser = voiceAudioContext.createAnalyser();
    voiceAnalyser.fftSize = 256;
    source.connect(voiceAnalyser);

    const bufferLength = voiceAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    let wasSpeaking = false;

    speakingCheckInterval = setInterval(() => {
      if (!voiceActive || isMicMuted) {
        if (wasSpeaking) {
          wasSpeaking = false;
          socket.emit('voiceSpeaking', { isSpeaking: false });
        }
        return;
      }

      voiceAnalyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
      const avg = sum / bufferLength;
      const isSpeaking = avg > 20; // speaking threshold

      if (isSpeaking !== wasSpeaking) {
        wasSpeaking = isSpeaking;
        socket.emit('voiceSpeaking', { isSpeaking });
        setSpeakingVisual(socket.id, isSpeaking);
      }
    }, 120);
  } catch (e) {}
}

function createPeerConnection(peerSocketId, isInitiator) {
  if (peerConnections.has(peerSocketId)) return peerConnections.get(peerSocketId);

  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections.set(peerSocketId, pc);

  if (localVoiceStream) {
    localVoiceStream.getTracks().forEach(track => {
      pc.addTrack(track, localVoiceStream);
    });
  }

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('voiceSignal', {
        targetId: peerSocketId,
        signal: { candidate: event.candidate }
      });
    }
  };

  pc.ontrack = (event) => {
    let audio = peerAudioElements.get(peerSocketId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      document.body.appendChild(audio);
      peerAudioElements.set(peerSocketId, audio);
    }
    audio.srcObject = event.streams[0];
  };

  if (isInitiator) {
    pc.onnegotiationneeded = async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('voiceSignal', {
          targetId: peerSocketId,
          signal: { sdp: pc.localDescription }
        });
      } catch (err) {
        console.error('Error creating offer:', err);
      }
    };
  }

  return pc;
}

// Socket Voice Handlers
socket.on('voicePeersList', ({ peers }) => {
  peers.forEach(peer => {
    createPeerConnection(peer.socketId, true);
  });
  renderVoiceRoster();
});

socket.on('voiceUserJoined', ({ socketId }) => {
  createPeerConnection(socketId, false);
  renderVoiceRoster();
});

socket.on('voiceUserLeft', ({ socketId }) => {
  if (peerConnections.has(socketId)) {
    peerConnections.get(socketId).close();
    peerConnections.delete(socketId);
  }
  if (peerAudioElements.has(socketId)) {
    const audio = peerAudioElements.get(socketId);
    if (audio.parentNode) audio.parentNode.removeChild(audio);
    peerAudioElements.delete(socketId);
  }
  setSpeakingVisual(socketId, false);
  renderVoiceRoster();
});

socket.on('voiceSignal', async ({ senderId, signal }) => {
  let pc = peerConnections.get(senderId);
  if (!pc) {
    pc = createPeerConnection(senderId, false);
  }

  try {
    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      if (signal.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('voiceSignal', {
          targetId: senderId,
          signal: { sdp: pc.localDescription }
        });
      }
    } else if (signal.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  } catch (err) {
    console.error('Signal handling error:', err);
  }
});

socket.on('voiceSpeakingState', ({ socketId, isSpeaking }) => {
  setSpeakingVisual(socketId, isSpeaking);
});

socket.on('voiceRosterUpdate', ({ voiceUsers }) => {
  renderVoiceRoster(voiceUsers);
});

function setSpeakingVisual(socketId, isSpeaking) {
  // Update in game player cards
  const cardAvatar = document.querySelector(`.game-player-card[data-socket="${socketId}"] .player-avatar-mini`);
  if (cardAvatar) {
    cardAvatar.classList.toggle('speaking', isSpeaking);
  }

  // Update in voice roster chip
  const rosterChip = document.querySelector(`.voice-peer-chip[data-socket="${socketId}"]`);
  if (rosterChip) {
    rosterChip.classList.toggle('speaking', isSpeaking);
  }
}

function renderVoiceRoster(voiceUsers) {
  const container = document.getElementById('voicePeersRoster');
  if (!container) return;

  if (!voiceUsers) {
    const myName = playerProfile.username || 'You';
    container.innerHTML = `<div class="voice-peer-chip" data-socket="${socket.id}"><span>${playerProfile.avatar || '👑'}</span> <span>${escapeHtml(myName)}</span></div>`;
    return;
  }

  container.innerHTML = voiceUsers.map(u => `
    <div class="voice-peer-chip ${u.socketId === socket.id ? 'is-me' : ''}" data-socket="${u.socketId}">
      <span>${u.avatar || '👑'}</span>
      <span>${escapeHtml(u.name)}</span>
      ${u.isMuted ? '<span>🔇</span>' : ''}
    </div>
  `).join('');
}

// ─── Colors & Board Geometry ─────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#e11d48', light: '#ffe4e6', dark: '#9f1239', border: '#fda4af', name: 'Ruby Royale' },
  green:  { hex: '#10b981', light: '#d1fae5', dark: '#047857', border: '#6ee7b7', name: 'Emerald VIP' },
  yellow: { hex: '#f59e0b', light: '#fef3c7', dark: '#b45309', border: '#fcd34d', name: 'Golden Vault' },
  blue:   { hex: '#2563eb', light: '#dbeafe', dark: '#1d4ed8', border: '#93c5fd', name: 'Sapphire Suite' }
};

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];

// 52-cell track coordinates (col, row)
const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],
  [7,0],
  [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
  [14,7],
  [14,8],[13,8],[12,8],[11,8],[10,8],[9,8],
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
  [7,14],
  [6,14],[6,13],[6,12],[6,11],[6,10],[6,9],
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
  [0,7],
  [0,6]
];

// Home paths
const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9]]
};

// Home bases (4 tokens in square)
const HOME_BASES = {
  red:    [[2,2],[4,2],[2,4],[4,4]],
  green:  [[10,2],[12,2],[10,4],[12,4]],
  yellow: [[10,10],[12,10],[10,12],[12,12]],
  blue:   [[2,10],[4,10],[2,12],[4,12]]
};

// ─── Game State ──────────────────────────────────────────────
let myId = null;
let currentRoom = null;
let isHost = false;
let players = [];
let tokens = {};
let currentPlayerIndex = 0;
let isMyTurn = false;
let diceRolled = false;
let diceValue = null;
let validMoves = [];

// 7-Second Turn Timer State
let clientTimerInterval = null;
let currentTimerDuration = 7;
let lastTickSecond = -1;

function stopClientTurnTimer() {
  if (clientTimerInterval) {
    clearInterval(clientTimerInterval);
    clientTimerInterval = null;
  }
  const container = document.getElementById('turnTimerContainer');
  if (container) container.classList.remove('active-timer', 'danger-timer');
  const fill = document.getElementById('timeBarFill');
  if (fill) fill.style.width = '0%';
  const sec = document.getElementById('timerSeconds');
  if (sec) sec.textContent = '0s';
  const badge = document.getElementById('diceTimerBadge');
  if (badge) badge.textContent = '0s';
}

function startClientTurnTimer(duration, phase, playerColor, playerId, playerName) {
  stopClientTurnTimer();
  currentTimerDuration = duration || 7;
  lastTickSecond = -1;

  const container = document.getElementById('turnTimerContainer');
  const fill = document.getElementById('timeBarFill');
  const sec = document.getElementById('timerSeconds');
  const label = document.getElementById('timerLabel');
  const badge = document.getElementById('diceTimerBadge');

  const isMe = playerId === myId;
  const phaseText = phase === 'roll' ? 'ROLL DICE' : 'CHOOSE PAWN';
  if (label) {
    label.innerHTML = `⏱️ ${phaseText} (${escapeHtml(playerName)})`;
    label.style.color = COLORS[playerColor]?.hex || '#fff';
  }

  const startTime = Date.now();
  const totalMs = currentTimerDuration * 1000;

  function update() {
    const elapsed = Date.now() - startTime;
    const remainingMs = Math.max(0, totalMs - elapsed);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const pct = Math.max(0, (remainingMs / totalMs) * 100);

    if (fill) {
      fill.style.width = `${pct}%`;
      fill.classList.remove('warning', 'danger');
      if (remainingSec <= 2) fill.classList.add('danger');
      else if (remainingSec <= 4) fill.classList.add('warning');
    }

    if (sec) {
      sec.textContent = `${remainingSec}s`;
      sec.classList.toggle('danger', remainingSec <= 2);
    }
    if (badge) {
      badge.textContent = `${remainingSec}s`;
      badge.classList.toggle('danger', remainingSec <= 2);
    }

    if (isMe && remainingSec <= 3 && remainingSec > 0 && remainingSec !== lastTickSecond) {
      lastTickSecond = remainingSec;
      playSound('tick');
    }

    if (remainingMs <= 0) {
      stopClientTurnTimer();
    }
  }

  update();
  clientTimerInterval = setInterval(update, 50);
}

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
  d.textContent = s || '';
  return d.innerHTML;
}

// ─── Screen Actions ──────────────────────────────────────────
function createRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim() || playerProfile.username || 'Host';
  playerProfile.username = name;
  socket.emit('createRoom', {
    playerName: name,
    persistentId: playerProfile.id,
    avatar: playerProfile.avatar
  });
}

function joinRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim() || playerProfile.username || 'High Roller';
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!code) { showError('Please enter a 5-letter table code.'); return; }
  playerProfile.username = name;
  socket.emit('joinRoom', {
    roomCode: code,
    playerName: name,
    persistentId: playerProfile.id,
    avatar: playerProfile.avatar
  });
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
  const url = `${window.location.origin}?room=${currentRoom}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => {
      const btn = document.getElementById('btnCopyLink');
      const orig = btn.innerHTML;
      btn.innerHTML = '<span>✅ Copied Link!</span>';
      setTimeout(() => { btn.innerHTML = orig; }, 2500);
    });
  } else {
    prompt('Share this table link with friends:', url);
  }
}

// ─── Socket Event Listeners ──────────────────────────────────

socket.on('connect', () => {
  myId = socket.id;
  loadPlayerProfile();
});

socket.on('roomCreated', (data) => {
  currentRoom = data.roomCode;
  isHost = true;
  players = data.players;
  if (data.profile) playerProfile = data.profile;
  updateProfileUI();

  document.getElementById('lobbyRoomCode').textContent = currentRoom;
  document.getElementById('hostControls').style.display = 'flex';
  document.getElementById('waitingMsg').style.display = 'none';
  renderLobbyPlayers();
  showScreen('lobby');
});

socket.on('roomJoined', (data) => {
  currentRoom = data.roomCode;
  isHost = false;
  players = data.players;
  if (data.profile) playerProfile = data.profile;
  updateProfileUI();

  document.getElementById('lobbyRoomCode').textContent = currentRoom;
  document.getElementById('hostControls').style.display = 'none';
  document.getElementById('waitingMsg').style.display = 'block';
  renderLobbyPlayers();
  showScreen('lobby');
});

socket.on('playerJoined', (data) => {
  players = data.players;
  renderLobbyPlayers();
  playSound('chip');
});

socket.on('playerLeft', (data) => {
  players = data.players;
  renderLobbyPlayers();
});

socket.on('gameStarted', (data) => {
  players = data.players;
  tokens = data.tokens;
  currentPlayerIndex = data.currentPlayerIndex;
  document.getElementById('gameRoomCode').textContent = currentRoom;

  initCanvas();
  renderGamePlayers();
  updateTurnUI();
  showScreen('game');
  playSound('chip');
});

socket.on('turnTimerStart', (data) => {
  startClientTurnTimer(data.duration, data.phase, data.playerColor, data.playerId, data.playerName);
});

socket.on('autoActionTriggered', (data) => {
  setMessage(data.message);
});

socket.on('diceRolled', (data) => {
  diceValue = data.diceValue;
  diceRolled = true;
  animateDiceRoll(diceValue);
  playSound('dice');

  const roller = players.find(p => p.id === data.playerId);
  const rollerName = roller ? roller.name : data.playerColor;
  setMessage(`${rollerName} rolled a ${diceValue}!`);
});

socket.on('validMoves', (data) => {
  validMoves = data.moves;
  if (data.autoMove && validMoves.length === 1) {
    setTimeout(() => {
      if (validMoves.length === 1) {
        socket.emit('moveToken', { tokenIndex: validMoves[0].tokenIndex });
        validMoves = [];
      }
    }, 450);
  } else {
    setMessage(`Rolled a ${diceValue}! Tap a glowing pawn to move.`);
  }
});

socket.on('tokenMoved', (data) => {
  tokens = data.tokens;
  validMoves = [];
  diceRolled = false;
  diceValue = null;

  playSound('step');

  if (data.captured) {
    playSound('capture');
    addCaptureParticles(data.captured);
  }

  updateTurnUI();
  renderGamePlayers();
});

socket.on('tokenCaptured', (data) => {
  const capColor = data.capturedColor;
  const byColor = data.byColor;
  const msg = `⚔️ ${capitalize(byColor)} captured ${capitalize(capColor)}'s pawn! (+25 🪙 Bounty)`;
  addChatMessage('TABLE', msg, '#f59e0b', '🪙');
  setMessage(msg);
});

socket.on('playerFinished', (data) => {
  const ord = ['1st', '2nd', '3rd', '4th'][data.rank - 1] || `${data.rank}th`;
  const msg = `🏆 ${data.playerName} finished in ${ord} Place!`;
  addChatMessage('TABLE', msg, '#10b981', '👑');
  setMessage(msg);
  playSound('win');
});

socket.on('extraTurn', (data) => {
  setMessage(`✨ ${data.reason}`);
});

socket.on('turnChanged', (data) => {
  currentPlayerIndex = data.currentPlayerIndex;
  diceRolled = false;
  diceValue = null;
  validMoves = [];
  updateTurnUI();
  renderGamePlayers();
});

socket.on('turnLost', (data) => {
  setMessage(`❌ ${capitalize(data.playerColor)}: ${data.reason}`);
});

socket.on('noMoves', (data) => {
  setMessage(`No valid moves for ${capitalize(data.playerColor)}.`);
});

socket.on('coinAwarded', (data) => {
  playSound('chip');
  showFloatingCoins(data.amount, data.reason);

  const me = getMyPlayer();
  if (me && me.color === data.playerColor) {
    playerProfile.coins = data.newBalance;
    updateProfileUI();
  }
});

socket.on('profileUpdated', (updated) => {
  if (updated) {
    playerProfile = updated;
    updateProfileUI();
  }
});

socket.on('gameOver', (data) => {
  stopClientTurnTimer();
  showGameOver(data);
  playSound('win');
});

socket.on('chatMessage', (data) => {
  addChatMessage(data.playerName, data.message, COLORS[data.playerColor]?.hex || '#fff', data.avatar);
});

socket.on('error', (data) => {
  showError(data.message);
  setMessage(data.message);
});

// ─── UI Rendering Functions ──────────────────────────────────

function renderLobbyPlayers() {
  const list = document.getElementById('playerList');
  document.getElementById('playerCount').textContent = players.length;

  list.innerHTML = players.map((p, idx) => {
    const isMe = p.id === myId;
    const clr = COLORS[p.color] || COLORS.red;
    return `
      <div class="player-item ${isMe ? 'is-me' : ''}">
        <div class="player-item-left">
          <div class="player-avatar-ring" style="background:${clr.hex};">
            ${p.avatar || '👑'}
          </div>
          <div class="player-name-wrap">
            <span class="player-name-text">${escapeHtml(p.name)} ${isMe ? '(You)' : ''}</span>
            <span class="player-color-tag" style="color:${clr.hex}">${clr.name}</span>
          </div>
        </div>
        <span class="badge" style="background:${clr.dark}; color:#fff; font-size:11px; padding:3px 8px; border-radius:10px;">
          Seat ${idx + 1}
        </span>
      </div>
    `;
  }).join('');
}

function updateTurnUI() {
  const current = players[currentPlayerIndex];
  if (!current) return;

  const me = getMyPlayer();
  isMyTurn = me && current.id === me.id;

  const banner = document.getElementById('turnBanner');
  const turnText = document.getElementById('turnText');
  const btnRoll = document.getElementById('btnRoll');
  const clr = COLORS[current.color] || COLORS.red;

  banner.style.borderColor = clr.hex;
  banner.style.boxShadow = `0 0 14px ${clr.hex}55`;

  if (isMyTurn) {
    turnText.innerHTML = `YOUR TURN (${clr.name}) - ROLL OR MOVE!`;
    turnText.style.color = '#fff';
    btnRoll.disabled = diceRolled;
    btnRoll.style.opacity = diceRolled ? '0.5' : '1';
  } else {
    turnText.innerHTML = `${escapeHtml(current.name)}'s Turn (${clr.name})`;
    turnText.style.color = clr.hex;
    btnRoll.disabled = true;
    btnRoll.style.opacity = '0.4';
  }
}

function renderGamePlayers() {
  const list = document.getElementById('gamePlayerList');
  if (!list) return;

  list.innerHTML = players.map(p => {
    const isCurrent = players[currentPlayerIndex]?.id === p.id;
    const clr = COLORS[p.color] || COLORS.red;
    const isMe = p.id === myId;
    const myToks = tokens[p.color] || [];
    const finishedCount = myToks.filter(t => t.state === 'finished').length;
    const coinsDisplay = isMe ? playerProfile.coins : 1000;

    return `
      <div class="game-player-card ${isCurrent ? 'active-turn' : ''}" data-socket="${p.id}">
        <div class="game-player-left">
          <div class="player-avatar-mini" style="background:${clr.hex};">
            ${p.avatar || '👑'}
          </div>
          <div class="game-player-name-col">
            <span class="game-player-name">${escapeHtml(p.name)}</span>
            <span class="game-player-chips">🪙 ${Number(coinsDisplay).toLocaleString()}</span>
          </div>
        </div>
        <div class="game-player-right">
          <span class="finished-counter">🏰 ${finishedCount}/4</span>
        </div>
      </div>
    `;
  }).join('');
}

function addChatMessage(author, message, color, avatar = '💬') {
  const container = document.getElementById('chatMessages');
  if (!container) return;

  const msgEl = document.createElement('div');
  msgEl.className = 'chat-msg';
  msgEl.innerHTML = `<span style="margin-right:4px;">${avatar}</span><strong class="chat-msg-author" style="color:${color}">${escapeHtml(author)}:</strong> ${escapeHtml(message)}`;
  container.appendChild(msgEl);
  container.scrollTop = container.scrollHeight;
}

function animateDiceRoll(finalValue) {
  const die = document.getElementById('diceDisplay');
  die.classList.add('rolling');

  setTimeout(() => {
    renderDicePips(finalValue);
    die.classList.remove('rolling');
  }, 500);
}

function renderDicePips(val) {
  const pipsContainer = document.getElementById('dicePips');
  pipsContainer.innerHTML = '';

  const pipPositions = {
    1: [[2,2]],
    2: [[1,1], [3,3]],
    3: [[1,1], [2,2], [3,3]],
    4: [[1,1], [1,3], [3,1], [3,3]],
    5: [[1,1], [1,3], [2,2], [3,1], [3,3]],
    6: [[1,1], [1,2], [1,3], [3,1], [3,2], [3,3]]
  };

  const coords = pipPositions[val] || [[2,2]];
  coords.forEach(([r, c]) => {
    const pip = document.createElement('span');
    pip.className = 'pip';
    pip.style.gridRow = r;
    pip.style.gridColumn = c;
    pipsContainer.appendChild(pip);
  });
}

function showGameOver(data) {
  const overlay = document.getElementById('gameOverOverlay');
  const results = document.getElementById('gameOverResults');
  overlay.style.display = 'flex';

  const summary = data.rewardsSummary || [];
  results.innerHTML = summary.map(r => {
    const isWinner = r.rank === 1;
    const rankBadge = r.rank === 1 ? '🥇 1st Place' : r.rank === 2 ? '🥈 2nd Place' : r.rank === 3 ? '🥉 3rd Place' : `${r.rank}th Place`;
    return `
      <div class="ranking-item ${isWinner ? 'rank-1' : ''}">
        <div class="ranking-left">
          <span class="ranking-badge">${r.avatar || '👑'}</span>
          <div>
            <div class="ranking-name">${escapeHtml(r.name)}</div>
            <div style="font-size:11px; color:#94a3b8;">${rankBadge} · ${r.captures || 0} Captures</div>
          </div>
        </div>
        <div class="ranking-coins">+${r.totalCoinsWon || 0} 🪙 Chips</div>
      </div>
    `;
  }).join('');
}

// ═══════════════════════════════════════════════════════════
//  Casino Canvas Board Renderer (60 FPS High Definition)
// ═══════════════════════════════════════════════════════════

let canvas, ctx;
const boardPx = 600;
const cellSize = boardPx / 15; // 40px
let rouletteAngle = 0;
const particles = [];

function initCanvas() {
  canvas = document.getElementById('boardCanvas');
  ctx = canvas.getContext('2d');

  const dpr = window.devicePixelRatio || 1;
  canvas.width = boardPx * dpr;
  canvas.height = boardPx * dpr;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  ctx.scale(dpr, dpr);

  requestAnimationFrame(gameLoop);
}

function gameLoop() {
  rouletteAngle += 0.015;
  drawCasinoBoard();
  drawPawns();
  updateAndDrawParticles();
  requestAnimationFrame(gameLoop);
}

function drawCasinoBoard() {
  const cs = cellSize;

  // Rich Emerald Green Baize Felt Underlay
  const bgGrad = ctx.createRadialGradient(300, 300, 20, 300, 300, 360);
  bgGrad.addColorStop(0, '#0d4227');
  bgGrad.addColorStop(0.7, '#072e1a');
  bgGrad.addColorStop(1, '#041d10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, boardPx, boardPx);

  // Outer Brass Gold Inset Border
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, boardPx - 6, boardPx - 6);

  // 4 Player Velvet Bases
  drawPlayerBase(0, 0, 6, 6, 'red');
  drawPlayerBase(9, 0, 6, 6, 'green');
  drawPlayerBase(9, 9, 6, 6, 'yellow');
  drawPlayerBase(0, 9, 6, 6, 'blue');

  // Track Tiles
  for (let i = 0; i < 52; i++) {
    const [c, r] = TRACK[i];
    drawTrackTile(c, r, i);
  }

  // Home Paths
  for (const clr of COLOR_ORDER) {
    HOME_PATHS[clr].forEach(([c, r]) => {
      drawHomePathTile(c, r, clr);
    });
  }

  // Center Home Roulette Wheel
  drawCenterRoulette();
}

function drawPlayerBase(col, row, w, h, clr) {
  const cs = cellSize;
  const x = col * cs;
  const y = row * cs;
  const bw = w * cs;
  const bh = h * cs;
  const cInfo = COLORS[clr];

  // Velvet quadrant fill
  const grad = ctx.createRadialGradient(x + bw/2, y + bh/2, 20, x + bw/2, y + bh/2, bw * 0.7);
  grad.addColorStop(0, cInfo.dark);
  grad.addColorStop(1, '#08180f');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, bw, bh);

  // Gold Inner Rim
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x + 6, y + 6, bw - 12, bh - 12);

  // Casino Table Name Banner
  ctx.fillStyle = '#f9df7b';
  ctx.font = `800 ${Math.floor(cs * 0.32)}px Cinzel, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cInfo.name.toUpperCase(), x + bw/2, y + 26);

  // 4 Chip Docks
  const bases = HOME_BASES[clr];
  bases.forEach(([bc, br]) => {
    const bx = bc * cs;
    const by = br * cs;
    const rad = cs * 0.65;

    // Gold-rimmed chip dock
    ctx.beginPath();
    ctx.arc(bx, by, rad, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(5, 18, 12, 0.7)';
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Subtle inner notch
    ctx.beginPath();
    ctx.arc(bx, by, rad * 0.6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.4)';
    ctx.stroke();
  });
}

function drawTrackTile(col, row, idx) {
  const cs = cellSize;
  const x = col * cs;
  const y = row * cs;

  // Mother-of-pearl ivory tile
  ctx.fillStyle = '#fdfdfb';
  ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);

  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1, y + 1, cs - 2, cs - 2);

  // Safe Position with Crown
  if (SAFE_POSITIONS.includes(idx)) {
    ctx.fillStyle = 'rgba(212, 175, 55, 0.25)';
    ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);

    ctx.fillStyle = '#d4af37';
    ctx.font = `${Math.floor(cs * 0.45)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👑', x + cs / 2, y + cs / 2);
  }
}

function drawHomePathTile(col, row, clr) {
  const cs = cellSize;
  const x = col * cs;
  const y = row * cs;
  const cInfo = COLORS[clr];

  ctx.fillStyle = cInfo.hex;
  ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);

  ctx.strokeStyle = '#ffd700';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 1, y + 1, cs - 2, cs - 2);
}

function drawCenterRoulette() {
  const cs = cellSize;
  const cx = 7.5 * cs;
  const cy = 7.5 * cs;
  const r = 1.5 * cs;

  ctx.save();
  ctx.translate(cx, cy);

  // Gold Outer Wheel Rim
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#102619';
  ctx.fill();
  ctx.strokeStyle = '#f9df7b';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Rotating Roulette Pockets
  ctx.rotate(rouletteAngle);
  const segments = 12;
  for (let i = 0; i < segments; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r - 3, (i * Math.PI * 2) / segments, ((i + 1) * Math.PI * 2) / segments);
    ctx.fillStyle = i % 2 === 0 ? '#b91c1c' : '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Center Golden Trophy Crest
  ctx.rotate(-rouletteAngle); // Keep trophy upright
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = '#f9df7b';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `${Math.floor(cs * 0.65)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', 0, 2);

  ctx.restore();
}

function drawPawns() {
  const cs = cellSize;
  const myColor = getMyPlayer()?.color;

  for (const clr of COLOR_ORDER) {
    const toks = tokens[clr];
    if (!toks) continue;

    for (let i = 0; i < 4; i++) {
      const tok = toks[i];
      let px, py;

      if (tok.state === 'home') {
        const base = HOME_BASES[clr][i];
        px = base[0] * cs;
        py = base[1] * cs;
      } else if (tok.state === 'active') {
        const [c, r] = TRACK[tok.trackPos];
        px = c * cs + cs / 2;
        py = r * cs + cs / 2;
      } else if (tok.state === 'homeColumn') {
        const [c, r] = HOME_PATHS[clr][tok.homePos];
        px = c * cs + cs / 2;
        py = r * cs + cs / 2;
      } else {
        continue; // finished
      }

      const isSelectable = isMyTurn && clr === myColor && validMoves.some(m => m.tokenIndex === i);
      drawCasinoPawn(px, py, clr, isSelectable);
    }
  }
}

function drawCasinoPawn(x, y, clr, isSelectable) {
  const cs = cellSize;
  const rad = cs * 0.42;
  const cInfo = COLORS[clr];

  ctx.save();

  // Pulsing Selection Halo
  if (isSelectable) {
    const pulse = (Math.sin(Date.now() / 150) + 1) / 2;
    ctx.beginPath();
    ctx.arc(x, y, rad + 6 + pulse * 4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 215, 0, ${0.4 + pulse * 0.4})`;
    ctx.fill();
  }

  // 3D Drop Shadow
  ctx.beginPath();
  ctx.arc(x + 2, y + 4, rad, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();

  // Outer Gold Edge
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fillStyle = '#d4af37';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Jewel Core
  ctx.beginPath();
  ctx.arc(x, y, rad * 0.75, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(x - 3, y - 3, 2, x, y, rad * 0.75);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.3, cInfo.hex);
  grad.addColorStop(1, cInfo.dark);
  ctx.fillStyle = grad;
  ctx.fill();

  // Specular Highlight Glint
  ctx.beginPath();
  ctx.arc(x - rad * 0.35, y - rad * 0.35, rad * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fill();

  ctx.restore();
}

function addCaptureParticles(captured) {
  const cs = cellSize;
  for (let i = 0; i < 16; i++) {
    particles.push({
      x: 300,
      y: 300,
      vx: (Math.random() - 0.5) * 8,
      vy: (Math.random() - 0.5) * 8,
      color: '#ffd700',
      size: Math.random() * 4 + 2,
      alpha: 1
    });
  }
}

function updateAndDrawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.alpha -= 0.03;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.alpha;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ─── Touch & Click Input ─────────────────────────────────────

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
  const hitRadius = Math.max(cs * 0.75, 30);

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

window.addEventListener('DOMContentLoaded', () => {
  const canvasEl = document.getElementById('boardCanvas');
  if (canvasEl) {
    canvasEl.addEventListener('click', (e) => handleCanvasTap(e.clientX, e.clientY));
    canvasEl.addEventListener('touchstart', (e) => {
      if (e.touches.length > 0) {
        handleCanvasTap(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
  }

  // Pre-fill room code from URL query param
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  if (roomParam) {
    const input = document.getElementById('roomCodeInput');
    if (input) {
      input.value = roomParam.toUpperCase().trim();
      document.getElementById('playerName').focus();
    }
  }

  loadPlayerProfile();
});
