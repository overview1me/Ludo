const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const db = require('./db.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── REST Endpoints for Profiles & Casino Economy ───────────

app.get('/api/profile/:id', (req, res) => {
  const profile = db.getProfile(req.params.id);
  res.json(profile);
});

app.post('/api/profile', (req, res) => {
  const { id, username, avatar } = req.body;
  if (!id) return res.status(400).json({ error: 'Missing player ID' });
  const updated = db.updateProfile(id, { username, avatar });
  res.json(updated);
});

app.post('/api/bonus/claim', (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ error: 'Missing player ID' });
  const result = db.claimHourlyBonus(id);
  res.json(result);
});

// ─── Constants ──────────────────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 50 },
  green:  { startPos: 13, homeEntryPos: 11 },
  yellow: { startPos: 26, homeEntryPos: 24 },
  blue:   { startPos: 39, homeEntryPos: 37 }
};

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];
const TURN_TIMEOUT_SECONDS = 10;

// Coin Reward Values
const REWARD_FIRST_PLACE = 500;
const REWARD_SECOND_PLACE = 200;
const REWARD_THIRD_PLACE = 75;
const REWARD_CAPTURE = 25;
const REWARD_TOKEN_HOME = 50;
const REWARD_ROLL_SIX = 10;

// ─── Room Management ────────────────────────────────────────
const rooms = new Map();

// Sanitize player data for Socket.IO emission — never send raw room objects
function sanitizePlayer(p) {
  return {
    id: p.id,
    persistentId: p.persistentId || null,
    name: p.name,
    color: p.color,
    avatar: p.avatar || '👑',
    isBot: !!p.isBot,
    disconnected: !!p.disconnected,
    inVoice: !!p.inVoice,
    isMuted: !!p.isMuted
  };
}
function sanitizePlayers(players) {
  return players.map(sanitizePlayer);
}

function generateRoomCode() {
  let code;
  do {
    code = String(Math.floor(100 + Math.random() * 900)); // 3-digit: 100-999
  } while (rooms.has(code));
  return code;
}

function createInitialTokens(colors) {
  const tokens = {};
  for (const c of colors) {
    tokens[c] = Array.from({ length: 4 }, () => ({
      state: 'home',    // home | active | homeColumn | finished
      trackPos: -1,
      homePos: -1       // 0 to 4 in home column
    }));
  }
  return tokens;
}

// ─── Game Logic ─────────────────────────────────────────────

function getStepsToHomeEntry(trackPos, homeEntryPos) {
  return (homeEntryPos - trackPos + 52) % 52;
}

function getValidMoves(game, playerColor, diceValue) {
  const cfg = PLAYER_CONFIG[playerColor];
  const tokens = game.tokens[playerColor];
  if (!tokens) return [];
  const moves = [];

  for (let i = 0; i < 4; i++) {
    const token = tokens[i];

    if (token.state === 'home') {
      if (diceValue === 6) {
        moves.push({ tokenIndex: i, type: 'enter', targetTrackPos: cfg.startPos });
      }
    } else if (token.state === 'active') {
      const stepsToEntry = getStepsToHomeEntry(token.trackPos, cfg.homeEntryPos);

      if (stepsToEntry === 0) {
        if (diceValue === 6) {
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (diceValue <= 5) {
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: diceValue - 1 });
        }
      } else if (diceValue <= stepsToEntry) {
        const newTrackPos = (token.trackPos + diceValue) % 52;
        moves.push({ tokenIndex: i, type: 'move', targetTrackPos: newTrackPos });
      } else {
        const rem = diceValue - stepsToEntry;
        if (rem === 6) {
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (rem <= 5) {
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: rem - 1 });
        }
      }
    } else if (token.state === 'homeColumn') {
      const newHomePos = token.homePos + diceValue;
      if (newHomePos < 5) {
        moves.push({ tokenIndex: i, type: 'homeMove', homePos: newHomePos });
      } else if (newHomePos === 5) {
        moves.push({ tokenIndex: i, type: 'finish' });
      }
    }
  }

  return moves;
}

function checkCapture(game, playerColor, trackPos) {
  if (SAFE_POSITIONS.includes(trackPos)) return null;

  for (const color of COLOR_ORDER) {
    if (color === playerColor) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    for (let i = 0; i < 4; i++) {
      if (tokens[i].state === 'active' && tokens[i].trackPos === trackPos) {
        tokens[i].state = 'home';
        tokens[i].trackPos = -1;
        tokens[i].homePos = -1;
        return { color, tokenIndex: i };
      }
    }
  }
  return null;
}

function checkPlayerFinished(game, playerColor) {
  return game.tokens[playerColor] && game.tokens[playerColor].every(t => t.state === 'finished');
}

function executeMove(game, playerColor, move) {
  const tokens = game.tokens[playerColor];
  const token = tokens[move.tokenIndex];
  let captured = null;
  let tokenFinished = false;

  switch (move.type) {
    case 'enter':
      token.state = 'active';
      token.trackPos = move.targetTrackPos;
      token.homePos = -1;
      captured = checkCapture(game, playerColor, token.trackPos);
      break;

    case 'move':
      token.trackPos = move.targetTrackPos;
      captured = checkCapture(game, playerColor, token.trackPos);
      break;

    case 'enterHome':
      token.state = 'homeColumn';
      token.trackPos = -1;
      token.homePos = move.homePos;
      break;

    case 'homeMove':
      token.homePos = move.homePos;
      break;

    case 'finish':
      token.state = 'finished';
      token.trackPos = -1;
      token.homePos = -1;
      tokenFinished = true;
      break;
  }

  return {
    captured,
    tokenFinished,
    allFinished: checkPlayerFinished(game, playerColor)
  };
}

function advanceTurn(game) {
  clearRoomTimer(game);
  const numPlayers = game.players.length;
  let next = (game.currentPlayerIndex + 1) % numPlayers;
  let attempts = 0;
  while (game.winners.includes(game.players[next].color) && attempts < numPlayers) {
    next = (next + 1) % numPlayers;
    attempts++;
  }
  game.currentPlayerIndex = next;
  game.diceValue = null;
  game.diceRolled = false;
  game.consecutiveSixes = 0;
}

// ─── 7-Second Turn Timer Management ─────────────────────────

function clearRoomTimer(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  room.turnTimerPhase = null;
}

function startTurnTimer(room, phase, duration = TURN_TIMEOUT_SECONDS) {
  clearRoomTimer(room);
  if (!room.gameStarted || room.gameOver) return;

  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer) return;

  // Skip disconnected non-bot players
  if (currentPlayer.disconnected && !currentPlayer.isBot) {
    const hasAvailablePlayer = room.players.some(p => (!p.disconnected || p.isBot) && !room.winners.includes(p.color));
    if (!hasAvailablePlayer) {
      clearRoomTimer(room);
      return;
    }
    advanceTurn(room);
    io.in(room.code).emit('turnChanged', {
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
    });
    setTimeout(() => {
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 200);
    return;
  }

  // Bots handle their own natural pacing
  if (currentPlayer.isBot) {
    scheduleBotTurnIfNeeded(room);
    return;
  }

  room.turnTimerPhase = phase;

  // Broadcast timer start to all players in the room
  io.in(room.code).emit('turnTimerStart', {
    duration,
    phase,
    playerColor: currentPlayer.color,
    playerId: currentPlayer.id,
    playerName: currentPlayer.name
  });

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!room.gameStarted || room.gameOver) return;
    const activePlayer = room.players[room.currentPlayerIndex];
    if (!activePlayer || activePlayer.id !== currentPlayer.id) return;

    if (phase === 'roll') {
      if (!room.diceRolled) {
        io.in(room.code).emit('autoActionTriggered', {
          action: 'roll',
          playerColor: activePlayer.color,
          playerName: activePlayer.name,
          message: `⏱️ Time's up! Auto-rolling for ${activePlayer.name}...`
        });
        handleRollDice(room, activePlayer);
      }
    } else if (phase === 'move') {
      if (room.diceRolled) {
        const validMoves = getValidMoves(room, activePlayer.color, room.diceValue);
        if (validMoves.length > 0) {
          const bestMove = selectBestBotMove(validMoves, room.tokens[activePlayer.color], PLAYER_CONFIG[activePlayer.color]);
          io.in(room.code).emit('autoActionTriggered', {
            action: 'move',
            playerColor: activePlayer.color,
            playerName: activePlayer.name,
            message: `⏱️ Time's up! Auto-moving pawn for ${activePlayer.name}...`
          });
          handleMoveToken(room, activePlayer, bestMove.tokenIndex);
        }
      }
    }
  }, duration * 1000);
}

// ─── Bot AI & Auto Move Logic ───────────────────────────────

function scheduleBotTurnIfNeeded(room) {
  if (!room.gameStarted || room.gameOver) return;
  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer || !currentPlayer.isBot) return;

  setTimeout(() => {
    if (!room.gameStarted || room.gameOver) return;
    if (room.players[room.currentPlayerIndex]?.id !== currentPlayer.id) return;
    if (room.diceRolled) return;

    handleRollDice(room, currentPlayer);
  }, 900);
}

function selectBestBotMove(moves, tokens, cfg) {
  if (moves.length === 1) return moves[0];

  let bestScore = -Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    let score = 0;
    if (move.type === 'finish') {
      score += 100;
    } else if (move.type === 'enter') {
      score += 50;
    } else if (move.type === 'enterHome') {
      score += 40;
    } else if (move.type === 'homeMove') {
      score += 35 + move.homePos;
    } else if (move.type === 'move') {
      if (SAFE_POSITIONS.includes(move.targetTrackPos)) score += 30;
      const dist = (move.targetTrackPos - cfg.startPos + 52) % 52;
      score += dist * 0.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

// ─── Dice Roll Handler with Casino Rewards ──────────────────

function handleRollDice(room, currentPlayer) {
  clearRoomTimer(room);

  const diceValue = Math.floor(Math.random() * 6) + 1;
  room.diceValue = diceValue;
  room.diceRolled = true;

  // Track stats
  if (!room.matchStats) room.matchStats = {};
  if (!room.matchStats[currentPlayer.color]) {
    room.matchStats[currentPlayer.color] = { captures: 0, finished: 0, sixes: 0, coinsEarned: 0 };
  }

  if (diceValue === 6) {
    room.matchStats[currentPlayer.color].sixes++;

    // Reward for rolling 6
    if (!currentPlayer.isBot && currentPlayer.persistentId) {
      const newBal = db.addCoins(currentPlayer.persistentId, REWARD_ROLL_SIX, 'Lucky 6');
      room.matchStats[currentPlayer.color].coinsEarned += REWARD_ROLL_SIX;
      io.in(room.code).emit('coinAwarded', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        amount: REWARD_ROLL_SIX,
        reason: 'Lucky 6! 🎲',
        newBalance: newBal
      });
    }

    room.consecutiveSixes++;
    if (room.consecutiveSixes >= 3) {
      io.in(room.code).emit('diceRolled', {
        diceValue,
        playerId: currentPlayer.id,
        playerColor: currentPlayer.color
      });
      io.in(room.code).emit('turnLost', {
        playerColor: currentPlayer.color,
        reason: 'Three consecutive sixes! Turn lost.'
      });
      advanceTurn(room);
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
      return;
    }
  } else {
    room.consecutiveSixes = 0;
  }

  const validMoves = getValidMoves(room, currentPlayer.color, diceValue);

  io.in(room.code).emit('diceRolled', {
    diceValue,
    playerId: currentPlayer.id,
    playerColor: currentPlayer.color
  });

  if (validMoves.length === 0) {
    setTimeout(() => {
      io.in(room.code).emit('noMoves', { playerColor: currentPlayer.color });
      if (diceValue !== 6) {
        advanceTurn(room);
      } else {
        room.diceRolled = false;
        room.diceValue = null;
      }
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 1000);
  } else if (currentPlayer.isBot) {
    setTimeout(() => {
      const bestMove = selectBestBotMove(validMoves, room.tokens[currentPlayer.color], PLAYER_CONFIG[currentPlayer.color]);
      handleMoveToken(room, currentPlayer, bestMove.tokenIndex);
    }, 800);
  } else if (validMoves.length === 1) {
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: true });
  } else {
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: false });
    startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
  }
}

// ─── Token Move Handler with Casino Captures & Finishes ──────

function handleMoveToken(room, currentPlayer, tokenIndex) {
  clearRoomTimer(room);

  const validMoves = getValidMoves(room, currentPlayer.color, room.diceValue);
  const move = validMoves.find(m => m.tokenIndex === tokenIndex);
  if (!move) return;

  const result = executeMove(room, currentPlayer.color, move);

  if (!room.matchStats) room.matchStats = {};
  if (!room.matchStats[currentPlayer.color]) {
    room.matchStats[currentPlayer.color] = { captures: 0, finished: 0, sixes: 0, coinsEarned: 0 };
  }

  io.in(room.code).emit('tokenMoved', {
    playerColor: currentPlayer.color,
    move,
    tokens: room.tokens,
    captured: result.captured,
    tokenFinished: result.tokenFinished
  });

  // Calculate box-hop animation delay so next turn starts only after pawn lands
  const stepCount = move.type === 'enter' ? 1 : (room.diceValue || 1);
  const animDelay = Math.min(950, Math.max(300, stepCount * 140));

  setTimeout(() => {
    if (!room.gameStarted) return;

    // Handle Capture Reward
    if (result.captured) {
      room.matchStats[currentPlayer.color].captures++;
      io.in(room.code).emit('tokenCaptured', {
        capturedColor: result.captured.color,
        capturedTokenIndex: result.captured.tokenIndex,
        byColor: currentPlayer.color
      });

      if (!currentPlayer.isBot && currentPlayer.persistentId) {
        const newBal = db.addCoins(currentPlayer.persistentId, REWARD_CAPTURE, 'Token Captured');
        room.matchStats[currentPlayer.color].coinsEarned += REWARD_CAPTURE;
        io.in(room.code).emit('coinAwarded', {
          playerColor: currentPlayer.color,
          playerName: currentPlayer.name,
          amount: REWARD_CAPTURE,
          reason: 'Bounty Capture! ⚔️',
          newBalance: newBal
        });
      }
    }

    // Handle Token Finished Reward
    if (result.tokenFinished) {
      room.matchStats[currentPlayer.color].finished++;
      if (!currentPlayer.isBot && currentPlayer.persistentId) {
        const newBal = db.addCoins(currentPlayer.persistentId, REWARD_TOKEN_HOME, 'Token Home');
        room.matchStats[currentPlayer.color].coinsEarned += REWARD_TOKEN_HOME;
        io.in(room.code).emit('coinAwarded', {
          playerColor: currentPlayer.color,
          playerName: currentPlayer.name,
          amount: REWARD_TOKEN_HOME,
          reason: 'Pawn Home! 🏰',
          newBalance: newBal
        });
      }
    }

    // Handle All Finished / Game Over
    if (result.allFinished) {
      room.winners.push(currentPlayer.color);
      const rank = room.winners.length;

      io.in(room.code).emit('playerFinished', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        rank
      });

      const activePlayers = room.players.filter(p => !room.winners.includes(p.color));
      if (activePlayers.length <= 1) {
        if (activePlayers.length === 1) {
          room.winners.push(activePlayers[0].color);
        }
        room.gameOver = true;
        clearRoomTimer(room);

        const rewardsSummary = [];
        const placementCoins = [REWARD_FIRST_PLACE, REWARD_SECOND_PLACE, REWARD_THIRD_PLACE, 0];

        room.players.forEach(p => {
          const pRank = room.winners.indexOf(p.color) + 1 || room.players.length;
          const placeReward = placementCoins[pRank - 1] || 0;
          const pStats = room.matchStats[p.color] || { captures: 0, finished: 0, sixes: 0, coinsEarned: 0 };
          const totalCoinsWon = pStats.coinsEarned + placeReward;

          if (!p.isBot && p.persistentId) {
            db.recordGameStats(p.persistentId, {
              rank: pRank,
              playersCount: room.players.length,
              coinsEarned: placeReward,
              captures: pStats.captures,
              finished: pStats.finished,
              sixes: pStats.sixes,
              roomCode: room.code
            });
            const updatedProfile = db.getProfile(p.persistentId);
            const userSock = io.sockets.sockets.get(p.id);
            if (userSock) {
              userSock.emit('profileUpdated', updatedProfile);
            }
          }

          rewardsSummary.push({
            color: p.color,
            name: p.name,
            avatar: p.avatar || '👑',
            rank: pRank,
            placeReward,
            inGameCoins: pStats.coinsEarned,
            totalCoinsWon,
            captures: pStats.captures,
            finished: pStats.finished
          });
        });

        rewardsSummary.sort((a, b) => a.rank - b.rank);

        io.in(room.code).emit('gameOver', {
          winners: room.winners,
          players: sanitizePlayers(room.players),
          rewardsSummary
        });
        return;
      }
    }

    const gotExtraTurn = (room.diceValue === 6 || result.captured !== null || result.tokenFinished) && !result.allFinished;

    if (gotExtraTurn) {
      room.diceRolled = false;
      room.diceValue = null;
      let reason = 'Rolled a 6! Roll again.';
      if (result.captured) reason = 'Captured an opponent! Bonus roll.';
      else if (result.tokenFinished) reason = 'Reached Home! Bonus roll.';

      io.in(room.code).emit('extraTurn', {
        playerColor: currentPlayer.color,
        reason
      });
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
    } else {
      advanceTurn(room);
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
    }

    startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
  }, animDelay);
}

// ─── Socket.IO Handler ─────────────────────────────────────

io.on('connection', (socket) => {

  // Create Room
  socket.on('createRoom', ({ playerName, persistentId, avatar }) => {
    const name = (playerName || 'Player 1').trim().slice(0, 15);
    const roomCode = generateRoomCode();
    const pid = persistentId || `usr_${Date.now()}`;
    const userAvatar = avatar || '👑';

    const profile = db.getProfile(pid, name);
    if (avatar) db.updateProfile(pid, { avatar });

    const room = {
      code: roomCode,
      hostId: socket.id,
      players: [{
        id: socket.id,
        persistentId: pid,
        name,
        color: 'red',
        avatar: profile.avatar || userAvatar,
        isBot: false,
        disconnected: false,
        inVoice: false,
        isMuted: false
      }],
      tokens: {},
      currentPlayerIndex: 0,
      diceValue: null,
      diceRolled: false,
      consecutiveSixes: 0,
      gameStarted: false,
      gameOver: false,
      winners: [],
      turnTimer: null,
      turnTimerPhase: null,
      matchStats: {},
      voiceUsers: new Map()
    };

    rooms.set(roomCode, room);
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.persistentId = pid;

    socket.emit('roomCreated', {
      roomCode,
      playerId: socket.id,
      players: sanitizePlayers(room.players),
      profile
    });
  });

  // Join Room (with reconnection support)
  socket.on('joinRoom', ({ roomCode, playerName, persistentId, avatar }) => {
    const code = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(code);

    if (!room) {
      socket.emit('error', { message: 'Room not found. Check the code and try again.' });
      return;
    }

    const name = (playerName || `Player ${room.players.length + 1}`).trim().slice(0, 15);
    const pid = persistentId || `usr_${Date.now()}`;

    // ─── RECONNECTION: Check if this player was previously in the room ───
    const existingPlayer = room.players.find(p =>
      !p.isBot && p.disconnected && (
        (p.persistentId && p.persistentId === pid) ||
        (p.name.toLowerCase() === name.toLowerCase())
      )
    );

    if (existingPlayer) {
      // Reconnect! Restore this player's seat
      const oldSocketId = existingPlayer.id;
      existingPlayer.id = socket.id;
      existingPlayer.persistentId = pid;
      existingPlayer.disconnected = false;
      existingPlayer.name = name;
      if (avatar) existingPlayer.avatar = avatar;

      socket.join(code);
      socket.roomCode = code;
      socket.persistentId = pid;

      const profile = db.getProfile(pid, name);

      // Send full game state to reconnected player
      socket.emit('roomJoined', {
        roomCode: code,
        playerId: socket.id,
        players: sanitizePlayers(room.players),
        profile,
        reconnected: true
      });

      if (room.gameStarted && !room.gameOver) {
        socket.emit('gameStarted', {
          players: sanitizePlayers(room.players),
          tokens: room.tokens,
          currentPlayerIndex: room.currentPlayerIndex,
          reconnected: true
        });
      }

      io.in(code).emit('playerReconnected', {
        playerName: name,
        playerColor: existingPlayer.color,
        players: sanitizePlayers(room.players)
      });

      console.log(`🔄 Player "${name}" reconnected to room ${code} as ${existingPlayer.color}`);

      // If it's now the reconnected player's turn, restart the timer
      if (room.gameStarted && !room.gameOver && room.players[room.currentPlayerIndex]?.id === socket.id) {
        startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
      }
      return;
    }

    // ─── Normal join (not reconnection) ───
    if (room.gameStarted) {
      socket.emit('error', { message: 'Game already in progress. If you were disconnected, use the same name to reconnect.' });
      return;
    }
    if (room.players.length >= 4) {
      socket.emit('error', { message: 'Room is full (max 4 players).' });
      return;
    }
    if (room.players.some(p => p.id === socket.id)) {
      socket.emit('error', { message: 'You are already in this room.' });
      return;
    }

    const color = COLOR_ORDER[room.players.length];
    const profile = db.getProfile(pid, name);
    if (avatar) db.updateProfile(pid, { avatar });

    const newPlayer = {
      id: socket.id,
      persistentId: pid,
      name,
      color,
      avatar: profile.avatar || avatar || '👑',
      isBot: false,
      disconnected: false,
      inVoice: false,
      isMuted: false
    };

    room.players.push(newPlayer);
    socket.join(code);
    socket.roomCode = code;
    socket.persistentId = pid;

    socket.emit('roomJoined', {
      roomCode: code,
      playerId: socket.id,
      players: sanitizePlayers(room.players),
      profile
    });
    io.in(code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

  // Add Bot
  socket.on('addBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted || room.players.length >= 4) return;

    const botNumber = room.players.filter(p => p.isBot).length + 1;
    const color = COLOR_ORDER[room.players.length];
    const botId = `bot_${Date.now()}_${botNumber}`;
    const botAvatars = ['🤖', '🎲', '🎰', '🃏'];
    const botNames = ['Casino Bot Alpha', 'VIP Dealer Bot', 'Lucky Bot 777', 'High Roller AI'];

    room.players.push({
      id: botId,
      persistentId: null,
      name: botNames[botNumber - 1] || `Bot ${botNumber}`,
      avatar: botAvatars[botNumber - 1] || '🤖',
      color,
      isBot: true,
      disconnected: false,
      inVoice: false,
      isMuted: false
    });

    io.in(room.code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

  // Remove Bot
  socket.on('removeBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted) return;

    const lastBotIdx = room.players.map(p => p.isBot).lastIndexOf(true);
    if (lastBotIdx !== -1) {
      room.players.splice(lastBotIdx, 1);
      room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
      io.in(room.code).emit('playerJoined', { players: sanitizePlayers(room.players) });
    }
  });

  // Start Game
  socket.on('startGame', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can start the game.' });
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players (or add Bots) to start.' });
      return;
    }

    const activeColors = room.players.map(p => p.color);
    room.tokens = createInitialTokens(activeColors);
    room.gameStarted = true;
    room.gameOver = false;
    room.currentPlayerIndex = 0;
    room.diceRolled = false;
    room.winners = [];
    room.matchStats = {};

    activeColors.forEach(c => {
      room.matchStats[c] = { captures: 0, finished: 0, sixes: 0, coinsEarned: 0 };
    });

    io.in(socket.roomCode).emit('gameStarted', {
      players: sanitizePlayers(room.players),
      tokens: room.tokens,
      currentPlayerIndex: room.currentPlayerIndex
    });

    startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
  });

  // Roll Dice
  socket.on('rollDice', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) {
      socket.emit('error', { message: 'Not your turn!' });
      return;
    }
    if (room.diceRolled) {
      socket.emit('error', { message: 'You already rolled. Choose a pawn to move.' });
      return;
    }

    handleRollDice(room, currentPlayer);
  });

  // Move Token
  socket.on('moveToken', ({ tokenIndex }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) return;
    if (!room.diceRolled) return;

    handleMoveToken(room, currentPlayer, tokenIndex);
  });

  // Chat Message
  socket.on('chatMessage', ({ message }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    io.in(socket.roomCode).emit('chatMessage', {
      playerName: player.name,
      playerColor: player.color,
      avatar: player.avatar || '👑',
      message: (message || '').slice(0, 200)
    });
  });

  // ─── WebRTC Voice Chat Signaling ──────────────────────────

  socket.on('voiceJoin', () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    player.inVoice = true;

    const currentVoicePeers = Array.from(room.voiceUsers.entries()).map(([peerSocketId, data]) => ({
      socketId: peerSocketId,
      name: data.name,
      color: data.color,
      avatar: data.avatar,
      isMuted: data.isMuted
    }));

    room.voiceUsers.set(socket.id, {
      name: player.name,
      color: player.color,
      avatar: player.avatar,
      isMuted: false
    });

    // Send the joining player the existing voice users list
    socket.emit('voicePeersList', { peers: currentVoicePeers });

    // Notify all other voice peers that a new player joined voice
    socket.to(room.code).emit('voiceUserJoined', {
      socketId: socket.id,
      name: player.name,
      color: player.color,
      avatar: player.avatar,
      isMuted: false
    });

    io.in(room.code).emit('voiceRosterUpdate', {
      voiceUsers: Array.from(room.voiceUsers.entries()).map(([sid, d]) => ({ socketId: sid, ...d }))
    });
  });

  socket.on('voiceLeave', () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (player) player.inVoice = false;

    if (room.voiceUsers.has(socket.id)) {
      room.voiceUsers.delete(socket.id);
      socket.to(room.code).emit('voiceUserLeft', { socketId: socket.id });
      io.in(room.code).emit('voiceRosterUpdate', {
        voiceUsers: Array.from(room.voiceUsers.entries()).map(([sid, d]) => ({ socketId: sid, ...d }))
      });
    }
  });

  socket.on('voiceSignal', ({ targetId, signal }) => {
    if (!targetId || !signal) return;
    io.to(targetId).emit('voiceSignal', {
      senderId: socket.id,
      signal
    });
  });

  socket.on('voiceMute', ({ isMuted }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (player) player.isMuted = !!isMuted;

    if (room.voiceUsers.has(socket.id)) {
      room.voiceUsers.get(socket.id).isMuted = !!isMuted;
      socket.to(room.code).emit('voiceMuteState', {
        socketId: socket.id,
        isMuted: !!isMuted
      });
    }
  });

  socket.on('voiceSpeaking', ({ isSpeaking }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    socket.to(room.code).emit('voiceSpeakingState', {
      socketId: socket.id,
      isSpeaking: !!isSpeaking
    });
  });

  // Disconnect
  socket.on('disconnect', () => {
    const roomCode = socket.roomCode;
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;

    // Clean up voice if user was active
    if (room.voiceUsers && room.voiceUsers.has(socket.id)) {
      room.voiceUsers.delete(socket.id);
      socket.to(roomCode).emit('voiceUserLeft', { socketId: socket.id });
    }

    const playerIndex = room.players.findIndex(p => p.id === socket.id);
    if (playerIndex === -1) return;
    const player = room.players[playerIndex];

    if (!room.gameStarted) {
      room.players.splice(playerIndex, 1);
      if (room.players.length === 0 || room.players.every(p => p.isBot)) {
        clearRoomTimer(room);
        rooms.delete(roomCode);
      } else {
        if (room.hostId === socket.id) {
          const firstHuman = room.players.find(p => !p.isBot);
          room.hostId = firstHuman ? firstHuman.id : room.players[0].id;
        }
        room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
        io.in(roomCode).emit('playerLeft', {
          players: sanitizePlayers(room.players),
          leftPlayer: player.name
        });
      }
    } else {
      // Game in progress: mark disconnected but KEEP their seat for reconnection
      player.disconnected = true;
      io.in(roomCode).emit('playerDisconnected', {
        playerName: player.name,
        playerColor: player.color,
        players: sanitizePlayers(room.players)
      });

      // If it was their turn, skip to next
      if (room.players[room.currentPlayerIndex]?.id === socket.id) {
        advanceTurn(room);
        io.in(roomCode).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
        });
        startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
      }

      // Only delete room if ALL humans are gone permanently (no one can reconnect after 5 min)
      // But keep room alive for reconnection for now
      const allHumansGone = room.players.every(p => p.isBot || p.disconnected);
      if (allHumansGone) {
        // Set a delayed cleanup — give 5 minutes for someone to reconnect
        if (!room.cleanupTimer) {
          room.cleanupTimer = setTimeout(() => {
            const stillAllGone = room.players.every(p => p.isBot || p.disconnected);
            if (stillAllGone) {
              clearRoomTimer(room);
              rooms.delete(roomCode);
              console.log(`🗑️ Room ${roomCode} cleaned up after all players left.`);
            }
          }, 5 * 60 * 1000); // 5 minutes
        }
      }
    }
  });
});

// ─── Health check ───────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

// ─── Start Server ───────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 Casino Ludo server running at http://localhost:${PORT}`);
});
