// ═══════════════════════════════════════════════════════════
//  LUDO ROYALE – MONTE CARLO CASINO HIGH ROLLER ENGINE v2
//  Numbered pieces, hopping, stacking, voice chat, reconnect
// ═══════════════════════════════════════════════════════════

const BACKEND_URL = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ? ''
  : 'https://ludo-cox.onrender.com';
const socket = io(BACKEND_URL || undefined);

// ─── Sound System (Web Audio API Synthesizer) ────────────────
let audioCtx = null;
let soundEnabled = true;

function initAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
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
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.2);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.24);
      osc.start(t); osc.stop(t + 0.24);
    } else if (type === 'chip') {
      const o1 = audioCtx.createOscillator();
      const o2 = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o1.connect(g); o2.connect(g); g.connect(audioCtx.destination);
      o1.type = 'sine'; o2.type = 'triangle';
      o1.frequency.setValueAtTime(1850, t);
      o1.frequency.exponentialRampToValueAtTime(1200, t + 0.08);
      o2.frequency.setValueAtTime(2600, t);
      o2.frequency.exponentialRampToValueAtTime(1600, t + 0.07);
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o1.start(t); o2.start(t); o1.stop(t + 0.09); o2.stop(t + 0.09);
    } else if (type === 'hop') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400, t);
      osc.frequency.exponentialRampToValueAtTime(800, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(600, t + 0.1);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
      osc.start(t); osc.stop(t + 0.12);
    } else if (type === 'capture') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(550, t);
      osc.frequency.exponentialRampToValueAtTime(80, t + 0.32);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.32);
      osc.start(t); osc.stop(t + 0.32);
    } else if (type === 'tick') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.04);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
      osc.start(t); osc.stop(t + 0.05);
    } else if (type === 'win') {
      const chords = [[523.25,659.25],[587.33,698.46],[659.25,783.99],[783.99,987.77],[1046.50,1318.51]];
      chords.forEach((chord, i) => {
        chord.forEach(freq => {
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.type = 'triangle'; o.connect(g); g.connect(audioCtx.destination);
          o.frequency.setValueAtTime(freq, t + i * 0.12);
          g.gain.setValueAtTime(0.2, t + i * 0.12);
          g.gain.exponentialRampToValueAtTime(0.005, t + i * 0.12 + 0.35);
          o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.35);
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
  id: '', username: 'High Roller', avatar: '👑', vipTier: '🥉 Bronze Bettor',
  coins: 1000, stats: { gamesPlayed:0, wins:0, captures:0, tokensFinished:0, sixesRolled:0, totalCoinsWon:0, winStreak:0, bestWinStreak:0 },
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
    const res = await fetch(`${BACKEND_URL}/api/profile/${pid}`);
    if (res.ok) { const data = await res.json(); if (data) playerProfile = data; }
  } catch (e) {}
  updateProfileUI();
}

function updateProfileUI() {
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('navCoinBalance', Number(playerProfile.coins || 0).toLocaleString());
  set('navPlayerName', playerProfile.username || 'High Roller');
  set('navPlayerAvatar', playerProfile.avatar || '👑');
  set('landingChipsCount', Number(playerProfile.coins || 0).toLocaleString());
  set('landingUsernameDisplay', playerProfile.username || 'High Roller');
  set('landingAvatarBadge', playerProfile.avatar || '👑');
  set('landingVipTier', playerProfile.vipTier || '🥉 Bronze Bettor');
  const nameInput = document.getElementById('playerName');
  if (nameInput && !nameInput.dataset.edited) nameInput.value = playerProfile.username || 'High Roller';
  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-avatar') === playerProfile.avatar);
  });
  set('modalPlayerNameInput', ''); // handled separately
  const mni = document.getElementById('modalPlayerNameInput');
  if (mni) mni.value = playerProfile.username || 'High Roller';
  set('modalAvatarDisplay', playerProfile.avatar || '👑');
  set('modalVipTier', playerProfile.vipTier || '🥉 Bronze Bettor');
  set('modalCoinsCount', Number(playerProfile.coins || 0).toLocaleString());
  const s = playerProfile.stats || {};
  set('statGames', s.gamesPlayed || 0);
  set('statWins', s.wins || 0);
  const rate = s.gamesPlayed ? Math.round((s.wins / s.gamesPlayed) * 100) : 0;
  set('statWinRate', `${rate}%`);
  set('statCaptures', s.captures || 0);
  set('statFinished', s.tokensFinished || 0);
  set('statSixes', s.sixesRolled || 0);
  const historyList = document.getElementById('matchHistoryList');
  const countEl = document.getElementById('historyCount');
  const hist = playerProfile.history || [];
  if (countEl) countEl.textContent = `${hist.length} Matches`;
  if (historyList) {
    if (hist.length === 0) {
      historyList.innerHTML = '<p class="empty-history-msg">No matches played yet.</p>';
    } else {
      historyList.innerHTML = hist.map(m => {
        const d = new Date(m.date);
        const ts = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
        const rc = m.rank===1?'rank-1':m.rank===2?'rank-2':m.rank===3?'rank-3':'';
        const rt = m.rank===1?'🥇 1st':m.rank===2?'🥈 2nd':m.rank===3?'🥉 3rd':`${m.rank}th`;
        return `<div class="history-item"><div style="display:flex;flex-direction:column;gap:2px;"><div style="display:flex;align-items:center;gap:8px;"><span class="history-rank-badge ${rc}">${rt}</span><strong style="color:#fff;">Table ${escapeHtml(m.roomCode||'---')}</strong></div><span style="font-size:10px;color:#94a3b8;">${ts} · ${m.captures||0} Bounties · ${m.finished||0} Home</span></div><span class="history-coins">+${m.coinsEarned||0} 🪙</span></div>`;
      }).join('');
    }
  }
}

async function selectAvatar(emoji) {
  playerProfile.avatar = emoji;
  updateProfileUI();
  try { await fetch(`${BACKEND_URL}/api/profile`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id:playerProfile.id,avatar:emoji}) }); } catch(e){}
}

async function saveProfileFromModal() {
  const inp = document.getElementById('modalPlayerNameInput');
  const newName = (inp.value||'High Roller').trim().slice(0,15);
  playerProfile.username = newName;
  updateProfileUI();
  try { await fetch(`${BACKEND_URL}/api/profile`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id:playerProfile.id,username:newName}) }); closeProfileModal(); showFloatingCoins(0,'Profile Saved! ✨'); } catch(e){}
}

async function claimHourlyBonus() {
  playSound('chip');
  try {
    const res = await fetch(`${BACKEND_URL}/api/bonus/claim`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id:playerProfile.id}) });
    const result = await res.json();
    if (result.success) { playerProfile.coins = result.newBalance; updateProfileUI(); showFloatingCoins(result.bonusAmount,'🎁 Free Chips!'); playSound('win'); }
    else showFloatingCoins(0, result.message||'Bonus not ready!');
  } catch(e){ showFloatingCoins(0,'Error claiming bonus'); }
}

function openProfileModal() { initAudio(); updateProfileUI(); document.getElementById('profileModal').style.display='flex'; }
function closeProfileModal() { document.getElementById('profileModal').style.display='none'; }

// ─── Floating Coins Animation ────────────────────────────────

function showFloatingCoins(amount, label, x, y) {
  const container = document.getElementById('floatingCoinsContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'floating-coin-popup';
  el.style.left = `${x !== undefined ? x : Math.floor(window.innerWidth/2)-80}px`;
  el.style.top = `${y !== undefined ? y : Math.floor(window.innerHeight/2)-30}px`;
  el.innerHTML = amount > 0 ? `<span>🪙</span> <span>+${amount} ${escapeHtml(label||'')}</span>` : `<span>✨</span> <span>${escapeHtml(label||'')}</span>`;
  container.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2300);
}

// ─── WebRTC Voice Chat (Fixed) ───────────────────────────────

let voiceActive = false;
let isMicMuted = false;
let localVoiceStream = null;
let voiceAudioCtx = null;
let voiceAnalyser = null;
let speakingCheckInterval = null;
const peerConnections = new Map();
const peerAudioElements = new Map();
const pendingCandidates = new Map(); // buffer ICE candidates until remote description set

const rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' }
  ]
};

async function toggleVoiceChat() {
  initAudio();
  if (!voiceActive) await joinVoiceChat();
  else leaveVoiceChat();
}

async function joinVoiceChat() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('Microphone access requires HTTPS or localhost.'); return;
    }
    localVoiceStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false
    });
    voiceActive = true; isMicMuted = false;
    updateVoiceUI(true);
    setupSpeakingDetection();
    socket.emit('voiceJoin');
    playSound('chip');
  } catch (err) {
    console.error('Mic error:', err);
    alert('Microphone permission denied or not available.');
  }
}

function leaveVoiceChat() {
  if (localVoiceStream) { localVoiceStream.getTracks().forEach(t => t.stop()); localVoiceStream = null; }
  if (speakingCheckInterval) { clearInterval(speakingCheckInterval); speakingCheckInterval = null; }
  peerConnections.forEach(pc => pc.close()); peerConnections.clear();
  pendingCandidates.clear();
  peerAudioElements.forEach(a => { if (a.parentNode) a.parentNode.removeChild(a); }); peerAudioElements.clear();
  voiceActive = false;
  updateVoiceUI(false);
  socket.emit('voiceLeave');
}

function toggleMicMute() {
  if (!localVoiceStream) return;
  isMicMuted = !isMicMuted;
  localVoiceStream.getAudioTracks().forEach(t => { t.enabled = !isMicMuted; });
  const icon = document.getElementById('muteMicIcon');
  const label = document.getElementById('muteMicLabel');
  if (icon) icon.textContent = isMicMuted ? '🔇' : '🎤';
  if (label) label.textContent = isMicMuted ? 'Unmute' : 'Mute';
  socket.emit('voiceMute', { isMuted: isMicMuted });
}

function updateVoiceUI(active) {
  const qBtn = document.getElementById('voiceQuickBtn');
  const qLbl = document.getElementById('voiceQuickLabel');
  const bar = document.getElementById('voiceStatusBar');
  const igBtn = document.getElementById('inGameVoiceBtn');
  const igTxt = document.getElementById('inGameVoiceText');
  if (qBtn) qBtn.classList.toggle('active', active);
  if (qLbl) qLbl.textContent = active ? 'Voice Live' : 'Voice Off';
  if (bar) bar.style.display = active ? 'flex' : 'none';
  if (igBtn) igBtn.classList.toggle('connected', active);
  if (igTxt) igTxt.textContent = active ? 'Voice: On' : 'Join Voice';
}

function setupSpeakingDetection() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    voiceAudioCtx = new AC();
    const src = voiceAudioCtx.createMediaStreamSource(localVoiceStream);
    voiceAnalyser = voiceAudioCtx.createAnalyser();
    voiceAnalyser.fftSize = 256;
    src.connect(voiceAnalyser);
    const buf = new Uint8Array(voiceAnalyser.frequencyBinCount);
    let was = false;
    speakingCheckInterval = setInterval(() => {
      if (!voiceActive || isMicMuted) { if (was) { was = false; socket.emit('voiceSpeaking',{isSpeaking:false}); } return; }
      voiceAnalyser.getByteFrequencyData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i];
      const is = (sum / buf.length) > 20;
      if (is !== was) { was = is; socket.emit('voiceSpeaking',{isSpeaking:is}); setSpeakingVisual(socket.id, is); }
    }, 120);
  } catch(e){}
}

function createPeerConnection(peerId, isInitiator) {
  if (peerConnections.has(peerId)) return peerConnections.get(peerId);
  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections.set(peerId, pc);
  pendingCandidates.set(peerId, []);

  if (localVoiceStream) {
    localVoiceStream.getTracks().forEach(track => pc.addTrack(track, localVoiceStream));
  }

  pc.onicecandidate = (ev) => {
    if (ev.candidate) socket.emit('voiceSignal', { targetId: peerId, signal: { candidate: ev.candidate } });
  };

  pc.ontrack = (ev) => {
    let audio = peerAudioElements.get(peerId);
    if (!audio) { audio = document.createElement('audio'); audio.autoplay = true; audio.playsInline = true; document.body.appendChild(audio); peerAudioElements.set(peerId, audio); }
    audio.srcObject = ev.streams[0];
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      console.warn(`Voice peer ${peerId} state: ${pc.connectionState}`);
    }
  };

  // If initiator, explicitly create & send offer after a tick (tracks already added)
  if (isInitiator) {
    setTimeout(async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('voiceSignal', { targetId: peerId, signal: { sdp: pc.localDescription } });
      } catch(e) { console.error('Offer error:', e); }
    }, 100);
  }

  return pc;
}

// Voice socket handlers
socket.on('voicePeersList', ({ peers }) => {
  // I just joined; create connections to everyone already in voice (I am initiator)
  peers.forEach(peer => createPeerConnection(peer.socketId, true));
  renderVoiceRoster();
});

socket.on('voiceUserJoined', ({ socketId }) => {
  // Someone new joined voice; they will send me an offer, I just prepare
  // Actually the NEW joiner is the initiator to existing peers via voicePeersList
  // So I (existing) am NOT initiator - I wait for their offer
  if (!peerConnections.has(socketId)) createPeerConnection(socketId, false);
  renderVoiceRoster();
});

socket.on('voiceUserLeft', ({ socketId }) => {
  if (peerConnections.has(socketId)) { peerConnections.get(socketId).close(); peerConnections.delete(socketId); }
  pendingCandidates.delete(socketId);
  if (peerAudioElements.has(socketId)) { const a = peerAudioElements.get(socketId); if (a.parentNode) a.parentNode.removeChild(a); peerAudioElements.delete(socketId); }
  setSpeakingVisual(socketId, false);
  renderVoiceRoster();
});

socket.on('voiceSignal', async ({ senderId, signal }) => {
  let pc = peerConnections.get(senderId);
  if (!pc) pc = createPeerConnection(senderId, false);

  try {
    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      // Flush buffered ICE candidates
      const buffered = pendingCandidates.get(senderId) || [];
      for (const c of buffered) { try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch(e){} }
      pendingCandidates.set(senderId, []);

      if (signal.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('voiceSignal', { targetId: senderId, signal: { sdp: pc.localDescription } });
      }
    } else if (signal.candidate) {
      // Buffer if remote description not set yet
      if (pc.remoteDescription && pc.remoteDescription.type) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      } else {
        const buf = pendingCandidates.get(senderId) || [];
        buf.push(signal.candidate);
        pendingCandidates.set(senderId, buf);
      }
    }
  } catch (err) { console.error('Voice signal error:', err); }
});

socket.on('voiceSpeakingState', ({ socketId, isSpeaking }) => setSpeakingVisual(socketId, isSpeaking));
socket.on('voiceRosterUpdate', ({ voiceUsers }) => renderVoiceRoster(voiceUsers));

function setSpeakingVisual(sid, speaking) {
  const av = document.querySelector(`.game-player-card[data-socket="${sid}"] .player-avatar-mini`);
  if (av) av.classList.toggle('speaking', speaking);
  const chip = document.querySelector(`.voice-peer-chip[data-socket="${sid}"]`);
  if (chip) chip.classList.toggle('speaking', speaking);
}

function renderVoiceRoster(voiceUsers) {
  const c = document.getElementById('voicePeersRoster');
  if (!c) return;
  if (!voiceUsers) { c.innerHTML = `<div class="voice-peer-chip" data-socket="${socket.id}"><span>${playerProfile.avatar||'👑'}</span> <span>${escapeHtml(playerProfile.username||'You')}</span></div>`; return; }
  c.innerHTML = voiceUsers.map(u => `<div class="voice-peer-chip ${u.socketId===socket.id?'is-me':''}" data-socket="${u.socketId}"><span>${u.avatar||'👑'}</span> <span>${escapeHtml(u.name)}</span>${u.isMuted?'<span>🔇</span>':''}</div>`).join('');
}

// ─── Board Geometry & Colors ─────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#e52521', light: '#fee2e2', dark: '#991b1b', border: '#fca5a5', name: 'Red' },
  green:  { hex: '#0f9d58', light: '#dcfce7', dark: '#166534', border: '#86efac', name: 'Green' },
  yellow: { hex: '#f5b000', light: '#fef3c7', dark: '#b45309', border: '#fde68a', name: 'Yellow' },
  blue:   { hex: '#0084ff', light: '#dbeafe', dark: '#1d4ed8', border: '#93c5fd', name: 'Blue' }
};

let currentRotationAngle = 1.5 * Math.PI; // Default: Red at lower-left

function getBoardRotationAngle(color) {
  switch (color) {
    case 'red':    return 1.5 * Math.PI; // Red at Lower-Left
    case 'green':  return 1.0 * Math.PI; // Green at Lower-Left
    case 'yellow': return 0.5 * Math.PI; // Yellow at Lower-Left
    case 'blue':   return 0;             // Blue at Lower-Left
    default:       return 1.5 * Math.PI;
  }
}

function getPlayerDisplayName(color) {
  const p = players.find(player => player.color === color);
  if (!p) return color.toUpperCase();
  const isMe = p.id === myId;
  if (isMe) {
    return 'You';
  }
  return p.name || 'Player';
}

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];

const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],
  [7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
  [14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
  [7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
  [0,7],[0,6]
];

const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9]]
};

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 50 },
  green:  { startPos: 13, homeEntryPos: 11 },
  yellow: { startPos: 26, homeEntryPos: 24 },
  blue:   { startPos: 39, homeEntryPos: 37 }
};

const HOME_BASES = {
  red:    [[2, 2], [4, 2], [2, 4], [4, 4]],
  green:  [[11, 2], [13, 2], [11, 4], [13, 4]],
  yellow: [[11, 11], [13, 11], [11, 13], [13, 13]],
  blue:   [[2, 11], [4, 11], [2, 13], [4, 13]]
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

// Step-by-step box hopping state
let activePawnHop = null;
const landingRipples = [];

// Turn timer
let clientTimerInterval = null;
let currentTimerDuration = 10;
let lastTickSecond = -1;

function stopClientTurnTimer() {
  if (clientTimerInterval) { clearInterval(clientTimerInterval); clientTimerInterval = null; }
  const fill = document.getElementById('timeBarFill'); if (fill) fill.style.width = '0%';
  const sec = document.getElementById('timerSeconds'); if (sec) sec.textContent = '0s';
  const badge = document.getElementById('diceTimerBadge'); if (badge) badge.textContent = '0s';
}

function startClientTurnTimer(duration, phase, playerColor, playerId, playerName) {
  stopClientTurnTimer();
  currentTimerDuration = duration || 10;
  lastTickSecond = -1;
  const fill = document.getElementById('timeBarFill');
  const sec = document.getElementById('timerSeconds');
  const label = document.getElementById('timerLabel');
  const badge = document.getElementById('diceTimerBadge');
  const isMe = playerId === myId;
  if (label) { label.innerHTML = `⏱️ ${phase==='roll'?'ROLL':'MOVE'} (${escapeHtml(playerName)})`; label.style.color = COLORS[playerColor]?.hex || '#fff'; }
  const startTime = Date.now();
  const totalMs = currentTimerDuration * 1000;
  function update() {
    const rem = Math.max(0, totalMs - (Date.now() - startTime));
    const s = Math.ceil(rem / 1000);
    const pct = Math.max(0, (rem / totalMs) * 100);
    if (fill) { fill.style.width = `${pct}%`; fill.classList.remove('warning','danger'); if (s<=3) fill.classList.add('danger'); else if (s<=5) fill.classList.add('warning'); }
    if (sec) { sec.textContent = `${s}s`; sec.classList.toggle('danger', s<=3); }
    if (badge) { badge.textContent = `${s}s`; badge.classList.toggle('danger', s<=3); }
    if (isMe && s <= 3 && s > 0 && s !== lastTickSecond) { lastTickSecond = s; playSound('tick'); }
    if (rem <= 0) stopClientTurnTimer();
  }
  update();
  clientTimerInterval = setInterval(update, 50);
}

// ─── Helpers ─────────────────────────────────────────────────
function showScreen(id) { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); document.getElementById(id).classList.add('active'); }
function showError(msg) { const el = document.getElementById('landingError'); el.textContent = msg; setTimeout(() => { if (el.textContent===msg) el.textContent=''; }, 4500); }
function setMessage(msg) { const el = document.getElementById('gameMessage'); if (el) el.textContent = msg; }
function getMyPlayer() { return players.find(p => p.id === myId); }
function capitalize(s) { return s ? s.charAt(0).toUpperCase()+s.slice(1) : ''; }
function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s||''; return d.innerHTML; }

// ─── Actions ─────────────────────────────────────────────────
function createRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim() || playerProfile.username || 'Host';
  playerProfile.username = name;
  socket.emit('createRoom', { playerName: name, persistentId: playerProfile.id, avatar: playerProfile.avatar });
}

function joinRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim() || playerProfile.username || 'High Roller';
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!code) { showError('Enter a 3-digit table code.'); return; }
  playerProfile.username = name;
  socket.emit('joinRoom', { roomCode: code, playerName: name, persistentId: playerProfile.id, avatar: playerProfile.avatar });
}

function addBot() { socket.emit('addBot'); }
function removeBot() { socket.emit('removeBot'); }
function startGame() { socket.emit('startGame'); }
function rollDice() { if (!isMyTurn) return; initAudio(); socket.emit('rollDice'); }
function sendChat() { const i = document.getElementById('chatInput'); const m = i.value.trim(); if (!m) return; socket.emit('chatMessage',{message:m}); i.value=''; }
function copyInviteLink() {
  const url = `${window.location.origin}?room=${currentRoom}`;
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => { const b = document.getElementById('btnCopyLink'); const o = b.innerHTML; b.innerHTML='<span>✅ Copied!</span>'; setTimeout(()=>{b.innerHTML=o;},2500); });
  else prompt('Share this link:', url);
}

// ─── Socket Events ───────────────────────────────────────────

socket.on('connect', () => { myId = socket.id; loadPlayerProfile(); });

socket.on('roomCreated', (data) => {
  currentRoom = data.roomCode; isHost = true; players = data.players;
  if (data.profile) playerProfile = data.profile; updateProfileUI();
  document.getElementById('lobbyRoomCode').textContent = currentRoom;
  document.getElementById('hostControls').style.display = 'flex';
  document.getElementById('waitingMsg').style.display = 'none';
  renderLobbyPlayers(); showScreen('lobby');
});

socket.on('roomJoined', (data) => {
  currentRoom = data.roomCode; isHost = false; players = data.players;
  if (data.profile) playerProfile = data.profile; updateProfileUI();
  document.getElementById('lobbyRoomCode').textContent = currentRoom;
  document.getElementById('hostControls').style.display = 'none';
  document.getElementById('waitingMsg').style.display = 'block';
  renderLobbyPlayers();
  if (data.reconnected) {
    addChatMessage('SYSTEM', '🔄 You reconnected to the table!', '#34d399', '✅');
  }
  showScreen('lobby');
});

socket.on('playerJoined', (data) => { players = data.players; renderLobbyPlayers(); playSound('chip'); });
socket.on('playerLeft', (data) => { players = data.players; renderLobbyPlayers(); });

socket.on('playerReconnected', (data) => {
  players = data.players;
  renderGamePlayers();
  addChatMessage('SYSTEM', `🔄 ${data.playerName} reconnected!`, '#34d399', '✅');
});

socket.on('gameStarted', (data) => {
  players = data.players; tokens = data.tokens; currentPlayerIndex = data.currentPlayerIndex;
  document.getElementById('gameRoomCode').textContent = currentRoom;
  hopAnimations = [];
  initCanvas(); renderGamePlayers(); updateTurnUI(); showScreen('game'); playSound('chip');
  if (data.reconnected) {
    addChatMessage('SYSTEM', '🔄 Game state restored!', '#34d399', '✅');
  }
});

socket.on('turnTimerStart', (data) => startClientTurnTimer(data.duration, data.phase, data.playerColor, data.playerId, data.playerName));
socket.on('autoActionTriggered', (data) => setMessage(data.message));

socket.on('diceRolled', (data) => {
  diceValue = data.diceValue; diceRolled = true;
  animateDiceRoll(diceValue); playSound('dice');
  const roller = players.find(p => p.id === data.playerId);
  setMessage(`${roller ? roller.name : data.playerColor} rolled a ${diceValue}!`);
});

socket.on('validMoves', (data) => {
  validMoves = data.moves;
  if (data.autoMove && validMoves.length === 1) {
    setTimeout(() => { if (validMoves.length === 1) { socket.emit('moveToken', {tokenIndex: validMoves[0].tokenIndex}); validMoves = []; } }, 450);
  } else { setMessage(`Rolled ${diceValue}! Tap a glowing pawn.`); }
});

socket.on('tokenMoved', (data) => {
  startBoxByBoxHop(data);
});

socket.on('tokenCaptured', (data) => {
  addChatMessage('TABLE', `⚔️ ${capitalize(data.byColor)} captured ${capitalize(data.capturedColor)}'s pawn!`, '#fbbf24', '🪙');
});

socket.on('playerFinished', (data) => {
  const ord = ['1st','2nd','3rd','4th'][data.rank-1]||`${data.rank}th`;
  addChatMessage('TABLE', `🏆 ${data.playerName} finished ${ord}!`, '#34d399', '👑');
  playSound('win');
});

socket.on('extraTurn', (data) => setMessage(`✨ ${data.reason}`));

socket.on('turnChanged', (data) => {
  currentPlayerIndex = data.currentPlayerIndex; diceRolled = false; diceValue = null; validMoves = [];
  updateTurnUI(); renderGamePlayers();
});

socket.on('turnLost', (data) => setMessage(`❌ ${capitalize(data.playerColor)}: ${data.reason}`));
socket.on('noMoves', (data) => setMessage(`No moves for ${capitalize(data.playerColor)}.`));

socket.on('coinAwarded', (data) => {
  playSound('chip'); showFloatingCoins(data.amount, data.reason);
  const me = getMyPlayer();
  if (me && me.color === data.playerColor) { playerProfile.coins = data.newBalance; updateProfileUI(); }
});

socket.on('profileUpdated', (updated) => { if (updated) { playerProfile = updated; updateProfileUI(); } });
socket.on('gameOver', (data) => { stopClientTurnTimer(); showGameOver(data); playSound('win'); });
socket.on('chatMessage', (data) => addChatMessage(data.playerName, data.message, COLORS[data.playerColor]?.hex||'#fff', data.avatar));
socket.on('error', (data) => { showError(data.message); setMessage(data.message); });
socket.on('playerDisconnected', (data) => {
  players = data.players; renderGamePlayers();
  addChatMessage('SYSTEM', `⚠️ ${data.playerName} disconnected (can rejoin)`, '#fbbf24', '⚡');
});

// ─── UI Rendering ────────────────────────────────────────────

function renderLobbyPlayers() {
  const list = document.getElementById('playerList');
  document.getElementById('playerCount').textContent = players.length;
  list.innerHTML = players.map((p, idx) => {
    const isMe = p.id === myId;
    const clr = COLORS[p.color] || COLORS.red;
    return `<div class="player-item ${isMe?'is-me':''}"><div class="player-item-left"><div class="player-avatar-ring" style="background:${clr.hex};">${p.avatar||'👑'}</div><div class="player-name-wrap"><span class="player-name-text">${escapeHtml(p.name)} ${isMe?'(You)':''}</span><span class="player-color-tag" style="color:${clr.hex}">${clr.name}</span></div></div><span style="background:${clr.dark};color:#fff;font-size:11px;padding:3px 8px;border-radius:10px;">Seat ${idx+1}</span></div>`;
  }).join('');
}

function updateTurnUI() {
  const cur = players[currentPlayerIndex]; if (!cur) return;
  const me = getMyPlayer(); isMyTurn = me && cur.id === me.id;
  const turnText = document.getElementById('turnText');
  const btnRoll = document.getElementById('btnRoll');
  const die = document.getElementById('diceDisplay');
  const clr = COLORS[cur.color] || COLORS.red;

  if (die) {
    die.style.background = `linear-gradient(135deg, ${clr.hex} 0%, ${clr.dark} 100%)`;
    die.style.borderColor = isMyTurn ? '#ffc93c' : 'rgba(255, 255, 255, 0.4)';
    die.style.boxShadow = isMyTurn
      ? `0 10px 24px rgba(0, 0, 0, 0.6), 0 0 18px ${clr.hex}99`
      : '0 8px 20px rgba(0, 0, 0, 0.5)';
  }

  if (isMyTurn) {
    if (turnText) { turnText.innerHTML = `YOUR TURN - ROLL!`; turnText.style.color = '#fff'; }
    if (btnRoll) {
      btnRoll.disabled = diceRolled;
      btnRoll.style.opacity = diceRolled ? '0.5' : '1';
      btnRoll.style.background = `linear-gradient(135deg, ${clr.hex} 0%, ${clr.dark} 100%)`;
      btnRoll.style.color = '#ffffff';
    }
  } else {
    if (turnText) { turnText.innerHTML = `${escapeHtml(cur.name)}'s Turn`; turnText.style.color = clr.hex; }
    if (btnRoll) {
      btnRoll.disabled = true;
      btnRoll.style.opacity = '0.4';
      btnRoll.style.background = '';
      btnRoll.style.color = '';
    }
  }
}

function renderGamePlayers() {
  const list = document.getElementById('gamePlayerList'); if (!list) return;
  list.innerHTML = players.map(p => {
    const isCur = players[currentPlayerIndex]?.id === p.id;
    const clr = COLORS[p.color] || COLORS.red;
    const isMe = p.id === myId;
    const toks = tokens[p.color] || [];
    const fin = toks.filter(t => t.state === 'finished').length;
    const dc = p.disconnected ? ' (DC)' : '';
    return `<div class="game-player-card ${isCur?'active-turn':''}" data-socket="${p.id}"><div class="game-player-left"><div class="player-avatar-mini" style="background:${clr.hex};${p.disconnected?'opacity:0.4;':''}">${p.avatar||'👑'}</div><div class="game-player-name-col"><span class="game-player-name">${escapeHtml(p.name)}${dc}</span><span class="game-player-chips">🪙 ${Number(isMe?playerProfile.coins:1000).toLocaleString()}</span></div></div><div class="game-player-right"><span class="finished-counter">🏰 ${fin}/4</span></div></div>`;
  }).join('');
}

function addChatMessage(author, message, color, avatar = '💬') {
  const c = document.getElementById('chatMessages'); if (!c) return;
  const el = document.createElement('div'); el.className = 'chat-msg';
  el.innerHTML = `<span style="margin-right:4px;">${avatar}</span><strong class="chat-msg-author" style="color:${color}">${escapeHtml(author)}:</strong> ${escapeHtml(message)}`;
  c.appendChild(el); c.scrollTop = c.scrollHeight;
}

function animateDiceRoll(val) {
  const die = document.getElementById('diceDisplay');
  die.classList.add('rolling');
  setTimeout(() => { renderDicePips(val); die.classList.remove('rolling'); }, 500);
}

function renderDicePips(val) {
  const c = document.getElementById('dicePips'); c.innerHTML = '';
  const pos = { 1:[[2,2]], 2:[[1,1],[3,3]], 3:[[1,1],[2,2],[3,3]], 4:[[1,1],[1,3],[3,1],[3,3]], 5:[[1,1],[1,3],[2,2],[3,1],[3,3]], 6:[[1,1],[1,2],[1,3],[3,1],[3,2],[3,3]] };
  (pos[val]||[[2,2]]).forEach(([r,col]) => { const p = document.createElement('span'); p.className='pip'; p.style.gridRow=r; p.style.gridColumn=col; c.appendChild(p); });
}

function showGameOver(data) {
  document.getElementById('gameOverOverlay').style.display = 'flex';
  const results = document.getElementById('gameOverResults');
  const summary = data.rewardsSummary || [];
  results.innerHTML = summary.map(r => {
    const rank = r.rank===1?'🥇 1st':r.rank===2?'🥈 2nd':r.rank===3?'🥉 3rd':`${r.rank}th`;
    return `<div class="ranking-item ${r.rank===1?'rank-1':''}"><div class="ranking-left"><span class="ranking-badge">${r.avatar||'👑'}</span><div><div class="ranking-name">${escapeHtml(r.name)}</div><div style="font-size:11px;color:#94a3b8;">${rank} · ${r.captures||0} Captures</div></div></div><div class="ranking-coins">+${r.totalCoinsWon||0} 🪙</div></div>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════
//  CANVAS RENDERER — Numbered Pieces, Stacking, Hopping
// ═══════════════════════════════════════════════════════════

let canvas, ctx;
const boardPx = 600;
const cellSize = boardPx / 15;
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
  const now = Date.now();
  const myColor = getMyPlayer()?.color;
  currentRotationAngle = getBoardRotationAngle(myColor);

  ctx.clearRect(0, 0, boardPx, boardPx);

  // Apply board rotation so current player's base is ALWAYS in the lower-left corner
  ctx.save();
  ctx.translate(boardPx / 2, boardPx / 2);
  ctx.rotate(currentRotationAngle);
  ctx.translate(-boardPx / 2, -boardPx / 2);

  drawBoard();
  drawAllPawns();
  updateAndDrawActiveHop(now);
  updateAndDrawLandingRipples(now);
  updateAndDrawParticles();

  ctx.restore();

  requestAnimationFrame(gameLoop);
}

// ─── Box-by-Box Hopping System ───────────────────────────────

function buildMoveWaypoints(playerColor, prevToken, move) {
  const cs = cellSize;
  const cfg = PLAYER_CONFIG[playerColor];
  const waypoints = [];
  if (!prevToken) return waypoints;

  if (move.type === 'enter') {
    const [c, r] = TRACK[move.targetTrackPos];
    waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
  } else if (move.type === 'move') {
    const fromPos = prevToken.trackPos;
    const toPos = move.targetTrackPos;
    const steps = (toPos - fromPos + 52) % 52;
    for (let s = 1; s <= steps; s++) {
      const p = (fromPos + s) % 52;
      const [c, r] = TRACK[p];
      waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
    }
  } else if (move.type === 'enterHome') {
    const fromPos = prevToken.trackPos;
    const stepsToEntry = (cfg.homeEntryPos - fromPos + 52) % 52;
    for (let s = 1; s <= stepsToEntry; s++) {
      const p = (fromPos + s) % 52;
      const [c, r] = TRACK[p];
      waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
    }
    for (let h = 0; h <= move.homePos; h++) {
      const [c, r] = HOME_PATHS[playerColor][h];
      waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
    }
  } else if (move.type === 'homeMove') {
    const fromHome = prevToken.homePos;
    for (let h = fromHome + 1; h <= move.homePos; h++) {
      const [c, r] = HOME_PATHS[playerColor][h];
      waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
    }
  } else if (move.type === 'finish') {
    if (prevToken.state === 'active') {
      const fromPos = prevToken.trackPos;
      const stepsToEntry = (cfg.homeEntryPos - fromPos + 52) % 52;
      for (let s = 1; s <= stepsToEntry; s++) {
        const p = (fromPos + s) % 52;
        const [c, r] = TRACK[p];
        waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
      }
      for (let h = 0; h <= 4; h++) {
        const [c, r] = HOME_PATHS[playerColor][h];
        waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
      }
      waypoints.push({ x: 7.5 * cs, y: 7.5 * cs });
    } else if (prevToken.state === 'homeColumn') {
      for (let h = prevToken.homePos + 1; h <= 4; h++) {
        const [c, r] = HOME_PATHS[playerColor][h];
        waypoints.push({ x: c * cs + cs/2, y: r * cs + cs/2 });
      }
      waypoints.push({ x: 7.5 * cs, y: 7.5 * cs });
    }
  }

  return waypoints;
}

function startBoxByBoxHop(data) {
  if (activePawnHop) finishActiveHop();

  const prevTok = tokens[data.playerColor]?.[data.move.tokenIndex];
  const waypoints = buildMoveWaypoints(data.playerColor, prevTok, data.move);

  validMoves = [];
  diceRolled = false;
  diceValue = null;

  if (waypoints.length > 0 && prevTok) {
    const cs = cellSize;
    let startX, startY;
    if (prevTok.state === 'home') {
      const b = HOME_BASES[data.playerColor][data.move.tokenIndex];
      startX = b[0] * cs; startY = b[1] * cs;
    } else if (prevTok.state === 'active') {
      const [c, r] = TRACK[prevTok.trackPos];
      startX = c * cs + cs/2; startY = r * cs + cs/2;
    } else if (prevTok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[data.playerColor][prevTok.homePos];
      startX = c * cs + cs/2; startY = r * cs + cs/2;
    } else {
      startX = waypoints[0].x; startY = waypoints[0].y;
    }

    activePawnHop = {
      color: data.playerColor,
      tokenIndex: data.move.tokenIndex,
      waypoints,
      currentStepIndex: 0,
      startX,
      startY,
      stepStartTime: Date.now(),
      stepDuration: 135,
      finalTokens: data.tokens,
      captured: data.captured,
      tokenFinished: data.tokenFinished
    };
  } else {
    tokens = data.tokens;
    playSound('hop');
    if (data.captured) playSound('capture');
    updateTurnUI();
    renderGamePlayers();
  }
}

function updateAndDrawActiveHop(now) {
  if (!activePawnHop) return;
  const ah = activePawnHop;
  const elapsed = now - ah.stepStartTime;
  const t = Math.min(1, elapsed / ah.stepDuration);

  const target = ah.waypoints[ah.currentStepIndex];
  if (!target) {
    finishActiveHop();
    return;
  }

  const curX = ah.startX + (target.x - ah.startX) * t;
  const curY = ah.startY + (target.y - ah.startY) * t;

  const bounceH = 16;
  const hopY = curY - Math.sin(t * Math.PI) * bounceH;
  const hopScale = 1 + 0.18 * Math.sin(t * Math.PI);

  // Ground shadow beneath hopping piece
  const shadowScale = Math.max(0.55, 1 - 0.35 * Math.sin(t * Math.PI));
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(curX, curY + 4, cellSize * 0.35 * shadowScale, cellSize * 0.20 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fill();
  ctx.restore();

  drawNumberedPawn(curX, hopY, ah.color, ah.tokenIndex + 1, false, hopScale, 10);

  if (t >= 1) {
    playSound('hop');
    addLandingRipple(target.x, target.y, ah.color);

    ah.currentStepIndex++;
    if (ah.currentStepIndex < ah.waypoints.length) {
      ah.startX = target.x;
      ah.startY = target.y;
      ah.stepStartTime = now;
    } else {
      finishActiveHop();
    }
  }
}

function finishActiveHop() {
  if (!activePawnHop) return;
  const ah = activePawnHop;
  tokens = ah.finalTokens;

  if (ah.captured) {
    playSound('capture');
    const finalWp = ah.waypoints[ah.waypoints.length - 1];
    if (finalWp) addCaptureParticles(finalWp.x, finalWp.y);
  }
  if (ah.tokenFinished) {
    playSound('win');
    addCelebrationParticles(7.5 * cellSize, 7.5 * cellSize);
  }

  activePawnHop = null;
  updateTurnUI();
  renderGamePlayers();
}

function addLandingRipple(x, y, color) {
  landingRipples.push({
    x, y, color,
    startTime: Date.now(),
    duration: 260
  });
}

function updateAndDrawLandingRipples(now) {
  for (let i = landingRipples.length - 1; i >= 0; i--) {
    const r = landingRipples[i];
    const elapsed = now - r.startTime;
    if (elapsed > r.duration) {
      landingRipples.splice(i, 1);
      continue;
    }
    const t = elapsed / r.duration;
    const rad = cellSize * (0.2 + t * 0.45);
    const alpha = (1 - t) * 0.7;
    const clr = COLORS[r.color]?.hex || '#ffc93c';

    ctx.save();
    ctx.beginPath();
    ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
    ctx.strokeStyle = clr;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.5 * (1 - t * 0.5);
    ctx.stroke();
    ctx.restore();
  }
}

// ─── Board Drawing ───────────────────────────────────────────

function drawBoard() {
  const cs = cellSize;

  // Crisp, clean white board base
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, boardPx, boardPx);

  // Elegant golden board boundary
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(2, 2, boardPx - 4, boardPx - 4);

  // 4 Player corner bases
  drawPlayerBase(0, 0, 6, 6, 'red');
  drawPlayerBase(9, 0, 6, 6, 'green');
  drawPlayerBase(9, 9, 6, 6, 'yellow');
  drawPlayerBase(0, 9, 6, 6, 'blue');

  // Track tiles
  for (let i = 0; i < 52; i++) {
    const [c, r] = TRACK[i];
    drawTrackTile(c, r, i);
  }

  // Home paths
  for (const clr of COLOR_ORDER) {
    HOME_PATHS[clr].forEach(([c, r], idx) => drawHomePathTile(c, r, clr, idx));
  }

  // Clean 4-Color Home Triangles & Central Trophy
  drawCenterLudoTriangles();
}

function drawPlayerBase(col, row, w, h, clr) {
  const cs = cellSize;
  const x = col * cs, y = row * cs, bw = w * cs, bh = h * cs;
  const ci = COLORS[clr];

  // Base background in solid clean vibrant color
  ctx.fillStyle = ci.hex;
  ctx.fillRect(x, y, bw, bh);

  // Outer gold frame
  ctx.strokeStyle = '#ffc93c';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);

  // White inner rounded plate for chips
  const plateX = x + cs * 0.85, plateY = y + cs * 0.85;
  const plateW = bw - cs * 1.7, plateH = bh - cs * 1.7;
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(plateX, plateY, plateW, plateH, 16);
  } else {
    ctx.rect(plateX, plateY, plateW, plateH);
  }
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Player Name Banner (clean dark pill badge, rendered upright)
  const displayName = getPlayerDisplayName(clr);
  const p = players.find(player => player.color === clr);
  const isMe = p && p.id === myId;
  const avatar = p?.avatar || (clr === 'red' ? '👑' : '🤖');

  ctx.save();
  ctx.translate(x + bw / 2, y + 20);
  ctx.rotate(-currentRotationAngle);

  ctx.font = '800 13px "Outfit", sans-serif';
  const labelText = `${avatar} ${displayName}`;
  const textWidth = ctx.measureText(labelText).width;
  const pillW = Math.max(76, Math.min(bw - 24, textWidth + 24));
  const pillH = 26;

  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 13);
  } else {
    ctx.rect(-pillW / 2, -pillH / 2, pillW, pillH);
  }
  ctx.fillStyle = isMe ? 'rgba(0, 0, 0, 0.7)' : 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  ctx.strokeStyle = isMe ? '#ffc93c' : 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = isMe ? 2 : 1.2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 3;
  ctx.fillText(labelText, 0, 0);
  ctx.shadowBlur = 0;
  ctx.restore();

  // 4 chip docks
  HOME_BASES[clr].forEach(([bc, br], idx) => {
    const bx = bc * cs, by = br * cs;
    const rad = cs * 0.44;

    const isDockOccupied = tokens[clr] && tokens[clr][idx] && tokens[clr][idx].state === 'home';

    // Outer dock circle
    ctx.beginPath(); ctx.arc(bx, by, rad, 0, Math.PI * 2);
    ctx.fillStyle = ci.light || '#f8fafc'; ctx.fill();
    ctx.strokeStyle = ci.hex; ctx.lineWidth = 2.5; ctx.stroke();

    // Inner dock ring
    ctx.beginPath(); ctx.arc(bx, by, rad * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = ci.hex + '22'; ctx.fill();
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 1; ctx.stroke();

    // Faint number label when pawn has moved out
    if (!isDockOccupied) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(-currentRotationAngle);
      ctx.fillStyle = ci.hex + '99';
      ctx.font = `800 ${Math.floor(cs * 0.36)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), 0, 0);
      ctx.restore();
    }
  });
}

function drawTrackTile(col, row, idx) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  const isSafe = SAFE_POSITIONS.includes(idx);

  if (isSafe) {
    // Clean safe spot with subtle golden hue
    ctx.fillStyle = '#fffdf0';
    ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

    // Upright star icon
    ctx.save();
    ctx.translate(x + cs / 2, y + cs / 2);
    ctx.rotate(-currentRotationAngle);
    ctx.fillStyle = '#f59e0b';
    ctx.font = `${Math.floor(cs * 0.52)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⭐', 0, 0);
    ctx.restore();
  } else {
    // Pure white clean track tile
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
  }
}

function drawHomePathTile(col, row, clr, idx) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  const ci = COLORS[clr];
  ctx.fillStyle = ci.hex;
  ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

  // Home path step number
  ctx.save();
  ctx.translate(x + cs/2, y + cs/2);
  ctx.rotate(-currentRotationAngle);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = `800 ${Math.floor(cs * 0.35)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(idx + 1), 0, 0);
  ctx.restore();
}

function drawCenterLudoTriangles() {
  const cs = cellSize;
  const cx = 7.5 * cs, cy = 7.5 * cs;
  const left = 6 * cs, right = 9 * cs;
  const top = 6 * cs, bottom = 9 * cs;

  // 1. Red Triangle (Left)
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(cx, cy);
  ctx.lineTo(left, bottom);
  ctx.closePath();
  ctx.fillStyle = COLORS.red.hex;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Green Triangle (Top)
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(cx, cy);
  ctx.lineTo(right, top);
  ctx.closePath();
  ctx.fillStyle = COLORS.green.hex;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 3. Yellow Triangle (Right)
  ctx.beginPath();
  ctx.moveTo(right, top);
  ctx.lineTo(cx, cy);
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fillStyle = COLORS.yellow.hex;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Blue Triangle (Bottom)
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(cx, cy);
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fillStyle = COLORS.blue.hex;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Directional arrowheads pointing into center
  drawTriangleArrow(left + cs * 0.45, cy, 0, '#ffffff');
  drawTriangleArrow(cx, top + cs * 0.45, Math.PI / 2, '#ffffff');
  drawTriangleArrow(right - cs * 0.45, cy, Math.PI, '#ffffff');
  drawTriangleArrow(cx, bottom - cs * 0.45, -Math.PI / 2, '#ffffff');

  // Central Gold Victory Badge
  ctx.beginPath();
  ctx.arc(cx, cy, cs * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc93c';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Trophy icon rendered upright
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-currentRotationAngle);
  ctx.font = `${Math.floor(cs * 0.58)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', 0, 1);
  ctx.restore();
}

function drawTriangleArrow(x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-9, -7);
  ctx.lineTo(7, 0);
  ctx.lineTo(-9, 7);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

// ─── Pawn Drawing with Numbers & Stacking ────────────────────

function getAllPawnsAtPosition(type, trackPos, homeColor, homePos) {
  const results = [];
  for (const clr of COLOR_ORDER) {
    const toks = tokens[clr]; if (!toks) continue;
    for (let i = 0; i < 4; i++) {
      const t = toks[i];
      // Skip if this token is currently in the middle of a hop animation
      if (activePawnHop && activePawnHop.color === clr && activePawnHop.tokenIndex === i) continue;

      if (type === 'track' && t.state === 'active' && t.trackPos === trackPos) {
        results.push({ color: clr, tokenIndex: i });
      } else if (type === 'home' && t.state === 'home' && clr === homeColor) {
        results.push({ color: clr, tokenIndex: i });
      } else if (type === 'homeColumn' && t.state === 'homeColumn' && clr === homeColor && t.homePos === homePos) {
        results.push({ color: clr, tokenIndex: i });
      }
    }
  }
  return results;
}

function drawAllPawns() {
  const cs = cellSize;
  const myColor = getMyPlayer()?.color;
  const drawnTrack = new Set();
  const drawnHomeCol = new Set();

  for (const clr of COLOR_ORDER) {
    const toks = tokens[clr]; if (!toks) continue;

    for (let i = 0; i < 4; i++) {
      const tok = toks[i];
      if (tok.state === 'finished') continue;

      // Skip the currently hopping pawn — it is rendered by updateAndDrawActiveHop()
      if (activePawnHop && activePawnHop.color === clr && activePawnHop.tokenIndex === i) continue;

      if (tok.state === 'home') {
        const base = HOME_BASES[clr][i];
        const px = base[0] * cs, py = base[1] * cs;
        const isSelectable = isMyTurn && clr === myColor && validMoves.some(m => m.tokenIndex === i);
        // Only bob when it's your turn and this pawn can be chosen to leave base
        const bob = isSelectable ? -Math.abs(Math.sin(Date.now() / 180)) * 3.5 : 0;
        drawNumberedPawn(px, py + bob, clr, i + 1, isSelectable, 1, 0);

      } else if (tok.state === 'active') {
        const key = `track_${tok.trackPos}`;
        if (drawnTrack.has(key)) continue;
        drawnTrack.add(key);

        const group = getAllPawnsAtPosition('track', tok.trackPos, null, null);
        const [c, r] = TRACK[tok.trackPos];
        const cx = c * cs + cs / 2, cy = r * cs + cs / 2;

        group.forEach((g, stackIdx) => {
          const isSelectable = isMyTurn && g.color === myColor && validMoves.some(m => m.tokenIndex === g.tokenIndex);
          const bob = isSelectable ? -Math.abs(Math.sin(Date.now() / 180)) * 3.5 : 0;

          // Symmetric, perfectly aligned multi-piece clustering
          let offsetX = 0, offsetY = 0, scale = 1;
          if (group.length === 2) {
            scale = 0.72;
            offsetX = stackIdx === 0 ? -6 : 6;
          } else if (group.length === 3) {
            scale = 0.65;
            if (stackIdx === 0) { offsetY = -6; }
            else if (stackIdx === 1) { offsetX = -6.5; offsetY = 5; }
            else { offsetX = 6.5; offsetY = 5; }
          } else if (group.length >= 4) {
            scale = 0.6;
            offsetX = (stackIdx % 2 === 0 ? -6 : 6);
            offsetY = (stackIdx < 2 ? -6 : 6);
          }

          drawNumberedPawn(cx + offsetX, cy + offsetY + bob, g.color, g.tokenIndex + 1, isSelectable, scale, stackIdx);
        });

      } else if (tok.state === 'homeColumn') {
        const key = `hc_${clr}_${tok.homePos}`;
        if (drawnHomeCol.has(key)) continue;
        drawnHomeCol.add(key);

        const group = getAllPawnsAtPosition('homeColumn', null, clr, tok.homePos);
        const [c, r] = HOME_PATHS[clr][tok.homePos];
        const cx = c * cs + cs / 2, cy = r * cs + cs / 2;

        group.forEach((g, stackIdx) => {
          const isSelectable = isMyTurn && g.color === myColor && validMoves.some(m => m.tokenIndex === g.tokenIndex);
          const bob = isSelectable ? -Math.abs(Math.sin(Date.now() / 180)) * 3.5 : 0;

          let offsetX = 0, offsetY = 0, scale = 1;
          if (group.length === 2) {
            scale = 0.72;
            offsetX = stackIdx === 0 ? -6 : 6;
          } else if (group.length === 3) {
            scale = 0.65;
            if (stackIdx === 0) { offsetY = -6; }
            else if (stackIdx === 1) { offsetX = -6.5; offsetY = 5; }
            else { offsetX = 6.5; offsetY = 5; }
          } else if (group.length >= 4) {
            scale = 0.6;
            offsetX = (stackIdx % 2 === 0 ? -6 : 6);
            offsetY = (stackIdx < 2 ? -6 : 6);
          }

          drawNumberedPawn(cx + offsetX, cy + offsetY + bob, g.color, g.tokenIndex + 1, isSelectable, scale, stackIdx);
        });
      }
    }
  }
}

function drawNumberedPawn(x, y, clr, num, isSelectable, scale = 1, stackOrder = 0) {
  const cs = cellSize;
  const rad = cs * 0.40 * scale;
  const ci = COLORS[clr];

  ctx.save();

  // Selection halo - golden pulsing ring
  if (isSelectable) {
    const pulse = (Math.sin(Date.now() / 140) + 1) / 2;
    ctx.beginPath();
    ctx.arc(x, y, rad + 5 + pulse * 4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 215, 0, ${0.35 + pulse * 0.4})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Soft drop shadow
  ctx.beginPath();
  ctx.arc(x + 1, y + 2.5, rad, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fill();

  // Outer gold rim
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc93c';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  ctx.stroke();

  // Colored jewel core
  ctx.beginPath();
  ctx.arc(x, y, rad * 0.78, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(x - 2 * scale, y - 2 * scale, 1, x, y, rad * 0.78);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, ci.hex);
  grad.addColorStop(1, ci.dark);
  ctx.fillStyle = grad;
  ctx.fill();

  // Specular highlight
  ctx.beginPath();
  ctx.arc(x - rad * 0.28, y - rad * 0.28, rad * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fill();

  // Crisp centered upright white number label (counter-rotated so it is always right-side up)
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-currentRotationAngle);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.floor(rad * 1.15)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 2.5;
  ctx.fillText(String(num), 0, 0);
  ctx.restore();

  ctx.restore();
}

function addCaptureParticles(cx = 300, cy = 300) {
  for (let i = 0; i < 24; i++) {
    const angle = (Math.PI * 2 * i) / 24 + Math.random() * 0.2;
    const speed = Math.random() * 6 + 3;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: ['#ffc93c','#ff2d55','#34d399','#60a5fa'][Math.floor(Math.random()*4)],
      size: Math.random() * 4 + 2.5,
      alpha: 1
    });
  }
}

function addCelebrationParticles(cx = 300, cy = 300) {
  for (let i = 0; i < 30; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 7 + 2;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      color: ['#ffc93c','#ffe066','#ffffff','#34d399'][Math.floor(Math.random()*4)],
      size: Math.random() * 5 + 2,
      alpha: 1
    });
  }
}

function updateAndDrawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.alpha -= 0.025;
    if (p.alpha <= 0) { particles.splice(i, 1); continue; }
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color; ctx.globalAlpha = p.alpha; ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ─── Touch & Click ───────────────────────────────────────────

function handleCanvasTap(clientX, clientY) {
  if (!isMyTurn || validMoves.length === 0) return;
  const rect = canvas.getBoundingClientRect();
  const scale = boardPx / rect.width;
  const screenX = (clientX - rect.left) * scale;
  const screenY = (clientY - rect.top) * scale;

  // Transform screen click back into un-rotated board coordinate space
  const cx = boardPx / 2, cy = boardPx / 2;
  const dx = screenX - cx;
  const dy = screenY - cy;
  const cos = Math.cos(-currentRotationAngle);
  const sin = Math.sin(-currentRotationAngle);
  const mx = cx + (dx * cos - dy * sin);
  const my = cy + (dx * sin + dy * cos);

  const cs = cellSize;
  const myColor = getMyPlayer()?.color;
  if (!myColor || !tokens[myColor]) return;

  let best = -1, minDist = Infinity;
  const hit = Math.max(cs * 0.85, 32);

  for (const move of validMoves) {
    const ti = move.tokenIndex;
    const tok = tokens[myColor][ti];
    let px, py;
    if (tok.state === 'home') {
      const b = HOME_BASES[myColor][ti];
      px = b[0] * cs; py = b[1] * cs;
    } else if (tok.state === 'active') {
      const [c, r] = TRACK[tok.trackPos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else if (tok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[myColor][tok.homePos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else continue;
    const d = Math.hypot(mx - px, my - py);
    if (d < hit && d < minDist) { minDist = d; best = ti; }
  }
  if (best >= 0) { socket.emit('moveToken', { tokenIndex: best }); validMoves = []; setMessage(''); }
}

window.addEventListener('DOMContentLoaded', () => {
  const c = document.getElementById('boardCanvas');
  if (c) {
    c.addEventListener('click', e => handleCanvasTap(e.clientX, e.clientY));
    c.addEventListener('touchstart', e => { if (e.touches.length > 0) handleCanvasTap(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  }
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room) { const inp = document.getElementById('roomCodeInput'); if (inp) { inp.value = room.toUpperCase().trim(); document.getElementById('playerName').focus(); } }
  // Mark name input as manually edited after user types
  const nameInput = document.getElementById('playerName');
  if (nameInput) nameInput.addEventListener('input', () => { nameInput.dataset.edited = 'true'; });
  loadPlayerProfile();
});
