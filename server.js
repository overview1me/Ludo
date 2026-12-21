const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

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

// ─── Constants ──────────────────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 50 },
  green:  { startPos: 13, homeEntryPos: 11 },
  yellow: { startPos: 26, homeEntryPos: 24 },
  blue:   { startPos: 39, homeEntryPos: 37 }
};

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];
const TURN_TIMEOUT_SECONDS = 15;

const TEAM_MAP = { red: 'A', yellow: 'A', green: 'B', blue: 'B' };
const TEAM_MATE = { red: 'yellow', yellow: 'red', green: 'blue', blue: 'green' };

const BOT_NAMES = ['Bot Alex', 'Bot Maya', 'Bot Sam', 'Bot Leo'];
const BOT_AVATARS = ['🤖', '🦊', '🐼', '🐸'];

// ─── Room Management ────────────────────────────────────────
const rooms = new Map();

function sanitizePlayer(p) {
  if (!p) return null;
  return {
    id: p.id,
    persistentId: p.persistentId || null,
    name: p.name,
    color: p.color,
    team: TEAM_MAP[p.color] || 'A',
    avatar: p.avatar || '😎',
    isBot: !!p.isBot,
    disconnected: !!p.disconnected
  };
}

function getPinCount(room) {
  return room.fastMode ? 2 : 4;
}

function areTeammates(room, colorA, colorB) {
  return Boolean(room.teamMode && TEAM_MAP[colorA] && TEAM_MAP[colorA] === TEAM_MAP[colorB]);
}

function getControlledColor(room, playerColor) {
  if (!room.teamMode) return playerColor;
  if (!checkPlayerFinished(room, playerColor)) return playerColor;
  const mate = TEAM_MATE[playerColor];
  if (mate && room.tokens[mate] && !checkPlayerFinished(room, mate)) {
    return mate;
  }
  return playerColor;
}

function needsSixToOpen(room, color) {
  const toks = room.tokens[color];
  if (!toks) return false;
  const hasHome = toks.some(t => t.state === 'home');
  const hasActiveOrCol = toks.some(t => t.state === 'active' || t.state === 'homeColumn');
  return hasHome && !hasActiveOrCol;
}

function isTeamFinished(room, team) {
  return room.players
    .filter(p => TEAM_MAP[p.color] === team)
    .every(p => checkPlayerFinished(room, p.color));
}

function sanitizePlayers(players) {
  return players.map(sanitizePlayer);
}

function generateRoomCode() {
  let code;
  do {
    code = String(Math.floor(100 + Math.random() * 900));
  } while (rooms.has(code));
  return code;
}

function createInitialTokens(colors, fastMode = false) {
  const count = fastMode ? 2 : 4;
  const tokens = {};
  for (const c of colors) {
    tokens[c] = Array.from({ length: count }, () => ({
      state: 'home', // home | active | homeColumn | finished
      trackPos: -1,
      homePos: -1
    }));
  }
  return tokens;
}

function ensureMatchStats(room, color) {
  if (!room.matchStats) room.matchStats = {};
  if (!room.matchStats[color]) {
    room.matchStats[color] = { captures: 0, finished: 0, sixes: 0 };
  }
  return room.matchStats[color];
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

  for (let i = 0; i < tokens.length; i++) {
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

function canCaptureAt(game, playerColor, trackPos) {
  if (SAFE_POSITIONS.includes(trackPos)) return false;
  for (const color of COLOR_ORDER) {
    if (color === playerColor || areTeammates(game, playerColor, color)) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    if (tokens.some(t => t.state === 'active' && t.trackPos === trackPos)) {
      return true;
    }
  }
  return false;
}

function checkCapture(game, playerColor, trackPos) {
  if (SAFE_POSITIONS.includes(trackPos)) return null;

  for (const color of COLOR_ORDER) {
    if (color === playerColor || areTeammates(game, playerColor, color)) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    for (let i = 0; i < tokens.length; i++) {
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
  return Boolean(
    game.tokens[playerColor] &&
    game.tokens[playerColor].every(t => t.state === 'finished')
  );
}

function executeMove(game, playerColor, move) {
  const token = game.tokens[playerColor][move.tokenIndex];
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
  // In Team Mode, a finished player still takes turns to move their teammate's pins!
  while (!game.teamMode && game.winners.includes(game.players[next].color) && attempts < numPlayers) {
    next = (next + 1) % numPlayers;
    attempts++;
  }
  game.currentPlayerIndex = next;
  game.diceValue = null;
  game.diceRolled = false;
  game.consecutiveSixes = 0;
}

// ─── 10-Second Turn Timer Management ────────────────────────

function clearRoomTimer(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  room.turnTimerPhase = null;
}

function clearPendingTimer(room) {
  if (room.pendingActionTimer) {
    clearTimeout(room.pendingActionTimer);
    room.pendingActionTimer = null;
  }
}

function startTurnTimer(room, phase, duration = TURN_TIMEOUT_SECONDS) {
  clearRoomTimer(room);
  if (!room.gameStarted || room.gameOver) return;

  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer) return;

  // Pause game cleanly if NO connected human remains (prevents infinite bot loops while nobody watches)
  const hasConnectedHuman = room.players.some(p => !p.isBot && !p.disconnected);
  if (!hasConnectedHuman) return;

  // Skip disconnected human players
  if (currentPlayer.disconnected && !currentPlayer.isBot) {
    const hasAvailable = room.players.some(
      p => (!p.disconnected || p.isBot) && (room.teamMode || !room.winners.includes(p.color))
    );
    if (!hasAvailable) return;

    advanceTurn(room);
    const nextP = room.players[room.currentPlayerIndex];
    io.in(room.code).emit('turnChanged', {
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: sanitizePlayer(nextP),
      controlledColor: getControlledColor(room, nextP.color)
    });
    clearPendingTimer(room);
    room.pendingActionTimer = setTimeout(() => {
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 200);
    return;
  }

  if (currentPlayer.isBot) {
    scheduleBotTurnIfNeeded(room);
    return;
  }

  const ctrlColor = getControlledColor(room, currentPlayer.color);
  room.turnTimerPhase = phase;
  io.in(room.code).emit('turnTimerStart', {
    duration,
    phase,
    playerColor: ctrlColor,
    playerId: currentPlayer.id,
    playerName: currentPlayer.name
  });

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!room.gameStarted || room.gameOver) return;
    const activePlayer = room.players[room.currentPlayerIndex];
    if (!activePlayer || activePlayer.id !== currentPlayer.id) return;
    const activeColor = getControlledColor(room, activePlayer.color);

    if (phase === 'roll' && !room.diceRolled) {
      io.in(room.code).emit('autoActionTriggered', {
        action: 'roll',
        playerColor: activeColor,
        playerName: activePlayer.name,
        message: `Time's up! Auto-rolling for ${activePlayer.name}...`
      });
      handleRollDice(room, activePlayer);
    } else if (phase === 'move' && room.diceRolled) {
      const validMoves = getValidMoves(room, activeColor, room.diceValue);
      if (validMoves.length > 0) {
        const bestMove = selectBestBotMove(room, activeColor, validMoves);
        io.in(room.code).emit('autoActionTriggered', {
          action: 'move',
          playerColor: activeColor,
          playerName: activePlayer.name,
          message: `Time's up! Auto-moving for ${activePlayer.name}...`
        });
        handleMoveToken(room, activePlayer, bestMove.tokenIndex);
      }
    }
  }, duration * 1000);
}

// ─── Smart Bot AI ───────────────────────────────────────────

function scheduleBotTurnIfNeeded(room) {
  if (!room.gameStarted || room.gameOver) return;
  if (!room.players.some(p => !p.isBot && !p.disconnected)) return;
  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer || !currentPlayer.isBot) return;

  clearPendingTimer(room);
  room.pendingActionTimer = setTimeout(() => {
    if (!room.gameStarted || room.gameOver || room.isAnimatingMove) return;
    if (room.players[room.currentPlayerIndex]?.id !== currentPlayer.id) return;
    if (room.diceRolled) return;
    handleRollDice(room, currentPlayer);
  }, 850);
}

function selectBestBotMove(room, playerColor, moves) {
  if (moves.length === 1) return moves[0];
  const cfg = PLAYER_CONFIG[playerColor];
  const tokens = room.tokens[playerColor] || [];

  let bestScore = -Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    let score = Math.random() * 2;
    if (move.type === 'finish') {
      score += 120;
    } else if (move.type === 'enter') {
      score += 65;
      if (canCaptureAt(room, playerColor, move.targetTrackPos)) score += 70;
    } else if (move.type === 'enterHome') {
      score += 55 + move.homePos;
    } else if (move.type === 'homeMove') {
      score += 45 + move.homePos * 3;
    } else if (move.type === 'move') {
      if (canCaptureAt(room, playerColor, move.targetTrackPos)) score += 85;
      if (SAFE_POSITIONS.includes(move.targetTrackPos)) score += 32;
      const dist = (move.targetTrackPos - cfg.startPos + 52) % 52;
      score += dist * 0.55;
      // Slightly prefer advancing tokens already further out or escaping danger
      const tok = tokens[move.tokenIndex];
      if (tok && tok.state === 'active' && SAFE_POSITIONS.includes(tok.trackPos)) {
        score -= 8;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function areMovesEquivalent(tokens, validMoves) {
  if (validMoves.length <= 1) return true;
  const firstTok = tokens[validMoves[0].tokenIndex];
  if (!firstTok) return false;

  // All valid moves are still in home base (identical unnumbered pins)
  if (validMoves.every(m => tokens[m.tokenIndex]?.state === 'home')) {
    return true;
  }

  // All valid moves are stacked on the exact same track square
  if (
    firstTok.state === 'active' &&
    validMoves.every(m => {
      const t = tokens[m.tokenIndex];
      return t && t.state === 'active' && t.trackPos === firstTok.trackPos;
    })
  ) {
    return true;
  }

  // All valid moves are stacked on the exact same home column square
  if (
    firstTok.state === 'homeColumn' &&
    validMoves.every(m => {
      const t = tokens[m.tokenIndex];
      return t && t.state === 'homeColumn' && t.homePos === firstTok.homePos;
    })
  ) {
    return true;
  }

  return false;
}

// ─── Dice & Move Handlers ───────────────────────────────────

function handleRollDice(room, currentPlayer) {
  if (!room.gameStarted || room.gameOver || room.diceRolled || room.isAnimatingMove) return;
  clearRoomTimer(room);
  clearPendingTimer(room);

  const ctrlColor = getControlledColor(room, currentPlayer.color);
  if (!room.drySixCount) room.drySixCount = {};

  // Mandatory 6 rule: if all unfinished pins are stuck in home base for 3 straight rounds, 4th roll is a 6
  const stuckInBase = needsSixToOpen(room, ctrlColor);
  let diceValue = Math.floor(Math.random() * 6) + 1;
  let forcedSix = false;

  if (stuckInBase && (room.drySixCount[ctrlColor] || 0) >= 3) {
    diceValue = 6;
    forcedSix = true;
  }

  if (diceValue === 6) {
    room.drySixCount[ctrlColor] = 0;
  } else if (stuckInBase) {
    room.drySixCount[ctrlColor] = (room.drySixCount[ctrlColor] || 0) + 1;
  } else {
    room.drySixCount[ctrlColor] = 0;
  }

  room.diceValue = diceValue;
  room.diceRolled = true;

  const stats = ensureMatchStats(room, currentPlayer.color);

  if (diceValue === 6) {
    stats.sixes++;
    room.consecutiveSixes++;

    if (room.consecutiveSixes >= 3) {
      io.in(room.code).emit('diceRolled', {
        diceValue,
        playerId: currentPlayer.id,
        playerColor: ctrlColor,
        forcedSix
      });
      io.in(room.code).emit('turnLost', {
        playerColor: ctrlColor,
        playerName: currentPlayer.name,
        reason: 'Three 6s in a row — turn skipped!'
      });
      room.pendingActionTimer = setTimeout(() => {
        if (!room.gameStarted || room.gameOver) return;
        advanceTurn(room);
        const nextP = room.players[room.currentPlayerIndex];
        io.in(room.code).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: sanitizePlayer(nextP),
          controlledColor: getControlledColor(room, nextP.color)
        });
        startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
      }, 950);
      return;
    }
  } else {
    room.consecutiveSixes = 0;
  }

  const validMoves = getValidMoves(room, ctrlColor, diceValue);

  io.in(room.code).emit('diceRolled', {
    diceValue,
    playerId: currentPlayer.id,
    playerColor: ctrlColor,
    forcedSix
  });

  if (validMoves.length === 0) {
    room.pendingActionTimer = setTimeout(() => {
      if (!room.gameStarted || room.gameOver) return;
      io.in(room.code).emit('noMoves', {
        playerColor: ctrlColor,
        playerName: currentPlayer.name
      });
      if (diceValue !== 6) {
        advanceTurn(room);
      } else {
        room.diceRolled = false;
        room.diceValue = null;
      }
      const nextP = room.players[room.currentPlayerIndex];
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(nextP),
        controlledColor: getControlledColor(room, nextP.color)
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 750);
  } else if (currentPlayer.isBot) {
    room.pendingActionTimer = setTimeout(() => {
      if (!room.gameStarted || room.gameOver) return;
      const bestMove = selectBestBotMove(room, ctrlColor, validMoves);
      handleMoveToken(room, currentPlayer, bestMove.tokenIndex);
    }, 680);
  } else if (areMovesEquivalent(room.tokens[ctrlColor] || [], validMoves)) {
    const autoMoveChoice = validMoves[0];
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: [autoMoveChoice], autoMove: true, controlledColor: ctrlColor });
    startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
  } else {
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: false, controlledColor: ctrlColor });
    startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
  }
}

function handleMoveToken(room, currentPlayer, tokenIndex) {
  if (!room.gameStarted || room.gameOver || !room.diceRolled || room.isAnimatingMove) return;

  const ctrlColor = getControlledColor(room, currentPlayer.color);
  const validMoves = getValidMoves(room, ctrlColor, room.diceValue);
  const move = validMoves.find(m => m.tokenIndex === tokenIndex);
  if (!move) return;

  clearRoomTimer(room);
  clearPendingTimer(room);

  // Immediately lock both flags so duplicate/rapid taps can NEVER double-move on one roll
  const rolledValue = room.diceValue;
  room.diceRolled = false;
  room.diceValue = null;
  room.isAnimatingMove = true;

  const result = executeMove(room, ctrlColor, move);
  const stats = ensureMatchStats(room, currentPlayer.color);

  io.in(room.code).emit('tokenMoved', {
    playerColor: ctrlColor,
    playerName: currentPlayer.name,
    move,
    tokens: room.tokens,
    captured: result.captured,
    tokenFinished: result.tokenFinished
  });

  // Match client box-by-box hop animation timing (+ capture return flight if needed)
  const stepCount = move.type === 'enter' ? 1 : (rolledValue || 1);
  const animDelay = Math.min(1250, Math.max(360, stepCount * 155 + (result.captured ? 300 : 100)));

  room.pendingActionTimer = setTimeout(() => {
    room.isAnimatingMove = false;
    if (!room.gameStarted || room.gameOver) return;

    if (result.captured) {
      stats.captures++;
      const capturedPlayer = room.players.find(p => p.color === result.captured.color);
      io.in(room.code).emit('tokenCaptured', {
        capturedColor: result.captured.color,
        capturedName: capturedPlayer ? capturedPlayer.name : result.captured.color,
        capturedTokenIndex: result.captured.tokenIndex,
        byColor: ctrlColor,
        byName: currentPlayer.name
      });
    }

    if (result.tokenFinished) {
      stats.finished++;
    }

    if (result.allFinished) {
      if (!room.winners.includes(ctrlColor)) {
        room.winners.push(ctrlColor);
      }

      if (room.teamMode) {
        const team = TEAM_MAP[ctrlColor];
        if (isTeamFinished(room, team)) {
          // Team wins immediately!
          room.gameOver = true;
          clearRoomTimer(room);
          clearPendingTimer(room);
          room.rematchReady = new Set();

          const winTeam = team;
          const loseTeam = winTeam === 'A' ? 'B' : 'A';
          const buildTeamPlayers = (tm) => room.players.filter(p => TEAM_MAP[p.color] === tm);

          const summary = [...buildTeamPlayers(winTeam), ...buildTeamPlayers(loseTeam)].map(p => {
            const pStats = room.matchStats[p.color] || { captures: 0, finished: 0, sixes: 0 };
            const isWin = TEAM_MAP[p.color] === winTeam;
            return {
              color: p.color,
              team: TEAM_MAP[p.color],
              name: p.name,
              avatar: p.avatar || '😎',
              rank: isWin ? 1 : 2,
              captures: pStats.captures,
              finished: room.tokens[p.color].filter(t => t.state === 'finished').length,
              totalPins: getPinCount(room),
              sixes: pStats.sixes
            };
          });

          const winningNames = buildTeamPlayers(winTeam).map(p => p.name).join(' & ');
          io.in(room.code).emit('gameOver', {
            teamMode: true,
            winningTeam: winTeam,
            winningNames,
            winners: room.winners,
            players: sanitizePlayers(room.players),
            summary
          });
          return;
        } else {
          const finishedP = room.players.find(p => p.color === ctrlColor) || currentPlayer;
          io.in(room.code).emit('playerFinished', {
            playerColor: ctrlColor,
            playerName: finishedP.name,
            rank: room.winners.length,
            helpingTeammate: true
          });
        }
      } else {
        const rank = room.winners.indexOf(ctrlColor) + 1;

        io.in(room.code).emit('playerFinished', {
          playerColor: ctrlColor,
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
          clearPendingTimer(room);
          room.rematchReady = new Set();

          const summary = room.players
            .map(p => {
              const pRank = room.winners.indexOf(p.color) + 1 || room.players.length;
              const pStats = room.matchStats[p.color] || { captures: 0, finished: 0, sixes: 0 };
              return {
                color: p.color,
                name: p.name,
                avatar: p.avatar || '😎',
                rank: pRank,
                captures: pStats.captures,
                finished: room.tokens[p.color].filter(t => t.state === 'finished').length,
                totalPins: getPinCount(room),
                sixes: pStats.sixes
              };
            })
            .sort((a, b) => a.rank - b.rank);

          io.in(room.code).emit('gameOver', {
            teamMode: false,
            winners: room.winners,
            players: sanitizePlayers(room.players),
            summary
          });
          return;
        }
      }
    }

    const gotExtraTurn =
      (rolledValue === 6 || result.captured !== null || result.tokenFinished) &&
      !(result.allFinished && !room.teamMode);

    if (gotExtraTurn) {
      room.diceRolled = false;
      room.diceValue = null;
      let reason = 'Rolled a 6! Roll again.';
      if (result.captured) reason = 'Captured a pin! Bonus roll.';
      else if (result.tokenFinished) reason = 'Pin made it home! Bonus roll.';

      const nextCtrl = getControlledColor(room, currentPlayer.color);
      io.in(room.code).emit('extraTurn', {
        playerColor: nextCtrl,
        playerName: currentPlayer.name,
        reason
      });
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex]),
        controlledColor: nextCtrl
      });
    } else {
      advanceTurn(room);
      const nextP = room.players[room.currentPlayerIndex];
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(nextP),
        controlledColor: getControlledColor(room, nextP.color)
      });
    }

    startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
  }, animDelay);
}

function startNewMatch(room) {
  clearRoomTimer(room);
  clearPendingTimer(room);
  const activeColors = room.players.map(p => p.color);
  room.tokens = createInitialTokens(activeColors, room.fastMode);
  room.gameStarted = true;
  room.gameOver = false;
  room.isAnimatingMove = false;
  room.currentPlayerIndex = 0;
  room.diceRolled = false;
  room.diceValue = null;
  room.consecutiveSixes = 0;
  room.winners = [];
  room.matchStats = {};
  room.drySixCount = {};
  room.rematchReady = new Set();
  activeColors.forEach(c => {
    room.matchStats[c] = { captures: 0, finished: 0, sixes: 0 };
    room.drySixCount[c] = 0;
  });

  const firstP = room.players[0];
  io.in(room.code).emit('gameStarted', {
    players: sanitizePlayers(room.players),
    tokens: room.tokens,
    currentPlayerIndex: 0,
    controlledColor: getControlledColor(room, firstP.color),
    fastMode: room.fastMode,
    teamMode: room.teamMode,
    pinCount: getPinCount(room)
  });

  startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
}

// ─── Leave Room Helper ──────────────────────────────────────

function handleLeaveSocket(socket, isExplicitLeave = false) {
  const roomCode = socket.roomCode;
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  socket.leave(roomCode);
  socket.roomCode = null;
  if (!room) return;

  const playerIndex = room.players.findIndex(p => p.id === socket.id);
  if (playerIndex === -1) return;
  const player = room.players[playerIndex];

  // Explicit leave in lobby removes the player immediately
  if (!room.gameStarted && isExplicitLeave) {
    room.players.splice(playerIndex, 1);
    if (room.players.length === 0 || room.players.every(p => p.isBot)) {
      clearRoomTimer(room);
      clearPendingTimer(room);
      rooms.delete(roomCode);
    } else {
      if (room.hostId === socket.id) {
        const firstHuman = room.players.find(p => !p.isBot);
        room.hostId = firstHuman ? firstHuman.id : room.players[0].id;
      }
      room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
      io.in(roomCode).emit('playerLeft', {
        players: sanitizePlayers(room.players),
        leftPlayer: player.name,
        hostId: room.hostId
      });
    }
    return;
  }

  // Accidental disconnect (including switching to WhatsApp in lobby!) or leaving mid-game:
  // keep the player's seat AND the room alive so they can jump right back in.
  player.disconnected = true;

  if (room.gameStarted && !room.gameOver) {
    io.in(roomCode).emit('playerDisconnected', {
      playerName: player.name,
      playerColor: player.color,
      players: sanitizePlayers(room.players)
    });

    if (room.players[room.currentPlayerIndex]?.id === socket.id) {
      clearRoomTimer(room);
      clearPendingTimer(room);
      room.isAnimatingMove = false;
      advanceTurn(room);
      const nextP = room.players[room.currentPlayerIndex];
      io.in(roomCode).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(nextP),
        controlledColor: getControlledColor(room, nextP.color)
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }
  } else if (room.gameOver && room.rematchReady) {
    room.rematchReady.delete(socket.id);
    const connectedHumans = room.players.filter(p => !p.isBot && !p.disconnected);
    const readyHumans = connectedHumans.filter(p => room.rematchReady.has(p.id));
    io.in(roomCode).emit('rematchUpdate', {
      readyCount: readyHumans.length,
      neededCount: connectedHumans.length,
      readyNames: readyHumans.map(p => p.name)
    });
    if (connectedHumans.length > 0 && readyHumans.length >= connectedHumans.length) {
      startNewMatch(room);
    }
  } else if (!room.gameStarted) {
    io.in(roomCode).emit('playerJoined', { players: sanitizePlayers(room.players) });
  }

  const allHumansGone = room.players.every(p => p.isBot || p.disconnected);
  if (allHumansGone && !room.cleanupTimer) {
    room.cleanupTimer = setTimeout(() => {
      const stillAllGone = room.players.every(p => p.isBot || p.disconnected);
      if (stillAllGone) {
        clearRoomTimer(room);
        clearPendingTimer(room);
        rooms.delete(roomCode);
      }
    }, 10 * 60 * 1000);
  }
}

// ─── Socket.IO Handlers ─────────────────────────────────────

io.on('connection', (socket) => {

  socket.on('createRoom', (payload = {}) => {
    const { playerName, persistentId, avatar } = payload || {};
    if (socket.roomCode) handleLeaveSocket(socket, true);

    const name = (playerName || 'Player 1').trim().slice(0, 15) || 'Player 1';
    const roomCode = generateRoomCode();
    const pid = persistentId || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const userAvatar = avatar || '😎';

    const room = {
      code: roomCode,
      hostId: socket.id,
      players: [{
        id: socket.id,
        persistentId: pid,
        name,
        color: 'red',
        avatar: userAvatar,
        isBot: false,
        disconnected: false
      }],
      tokens: {},
      currentPlayerIndex: 0,
      diceValue: null,
      diceRolled: false,
      consecutiveSixes: 0,
      gameStarted: false,
      gameOver: false,
      isAnimatingMove: false,
      winners: [],
      turnTimer: null,
      turnTimerPhase: null,
      pendingActionTimer: null,
      cleanupTimer: null,
      fastMode: false,
      teamMode: false,
      drySixCount: {},
      rematchReady: new Set(),
      matchStats: {}
    };

    rooms.set(roomCode, room);
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.persistentId = pid;

    socket.emit('roomCreated', {
      roomCode,
      playerId: socket.id,
      hostId: room.hostId,
      players: sanitizePlayers(room.players),
      fastMode: room.fastMode,
      teamMode: room.teamMode
    });
  });

  socket.on('joinRoom', (payload = {}) => {
    const { roomCode, playerName, persistentId, avatar, autoRejoin } = payload || {};
    const code = String(roomCode || '').trim();
    const room = rooms.get(code);

    if (!room) {
      if (autoRejoin) {
        socket.emit('rejoinFailed', { roomCode: code });
      } else {
        socket.emit('error', { message: 'Room not found. Double-check the 3-digit code.' });
      }
      return;
    }

    const name = String(playerName || `Player ${room.players.length + 1}`).trim().slice(0, 15) || `Player ${room.players.length + 1}`;
    const pid = persistentId || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Two-pass reconnection matcher:
    // 1) Always prefer a DISCONNECTED seat first (exact pid+name, then pid, then name)
    // 2) Only take over a still-connected seat when autoRejoin or its socket is dead,
    //    AND prefer matching name so two tabs on the same PC never steal each other's seat!
    const lowerName = name.toLowerCase();
    const existingPlayer =
      room.players.find(p => !p.isBot && p.disconnected && p.persistentId === pid && p.name.toLowerCase() === lowerName) ||
      room.players.find(p => !p.isBot && p.disconnected && p.persistentId === pid) ||
      room.players.find(p => !p.isBot && p.disconnected && p.name.toLowerCase() === lowerName) ||
      room.players.find(p => {
        if (p.isBot || !p.persistentId || p.persistentId !== pid) return false;
        const oldSockAlive = Boolean(io.sockets.sockets.get(p.id)?.connected);
        return (!oldSockAlive) || (autoRejoin && p.name.toLowerCase() === lowerName);
      });

    if (existingPlayer) {
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      if (room.hostId === existingPlayer.id) {
        room.hostId = socket.id;
      }
      existingPlayer.id = socket.id;
      existingPlayer.persistentId = pid;
      existingPlayer.disconnected = false;
      existingPlayer.name = name;
      if (avatar) existingPlayer.avatar = avatar;

      socket.join(code);
      socket.roomCode = code;
      socket.persistentId = pid;

      socket.emit('roomJoined', {
        roomCode: code,
        playerId: socket.id,
        hostId: room.hostId,
        players: sanitizePlayers(room.players),
        fastMode: room.fastMode,
        teamMode: room.teamMode,
        gameStarted: room.gameStarted,
        reconnected: true
      });

      if (room.gameStarted && !room.gameOver) {
        const curP = room.players[room.currentPlayerIndex];
        socket.emit('gameStarted', {
          players: sanitizePlayers(room.players),
          tokens: room.tokens,
          currentPlayerIndex: room.currentPlayerIndex,
          controlledColor: curP ? getControlledColor(room, curP.color) : 'red',
          fastMode: room.fastMode,
          teamMode: room.teamMode,
          pinCount: getPinCount(room),
          diceValue: room.diceValue,
          diceRolled: room.diceRolled,
          reconnected: true
        });
      }

      io.in(code).emit('playerReconnected', {
        playerName: name,
        playerColor: existingPlayer.color,
        players: sanitizePlayers(room.players)
      });

      if (room.gameStarted && !room.gameOver) {
        const activeTurnPlayer = room.players[room.currentPlayerIndex];
        if (activeTurnPlayer?.id === socket.id) {
          const ctrlColor = getControlledColor(room, existingPlayer.color);
          if (room.diceRolled && room.diceValue) {
            const validMoves = getValidMoves(room, ctrlColor, room.diceValue);
            if (validMoves.length > 0) {
              const isAuto = areMovesEquivalent(room.tokens[ctrlColor] || [], validMoves);
              socket.emit('validMoves', {
                moves: isAuto ? [validMoves[0]] : validMoves,
                autoMove: isAuto,
                controlledColor: ctrlColor
              });
            }
            startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
          } else if (!room.isAnimatingMove) {
            startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
          }
        } else if (!room.turnTimer && !room.pendingActionTimer && !room.isAnimatingMove) {
          // Resume game if it was paused because all humans were away
          startTurnTimer(room, room.diceRolled ? 'move' : 'roll', TURN_TIMEOUT_SECONDS);
        }
      }
      return;
    }

    if (autoRejoin) {
      socket.emit('rejoinFailed', { roomCode: code });
      return;
    }

    if (room.gameStarted) {
      socket.emit('error', { message: 'Game already started. Use your previous name to rejoin.' });
      return;
    }
    if (room.players.length >= 4) {
      socket.emit('error', { message: 'This room is full (4/4 players).' });
      return;
    }
    if (room.players.some(p => p.id === socket.id)) {
      socket.emit('error', { message: 'You are already in this room.' });
      return;
    }

    const color = COLOR_ORDER[room.players.length];
    room.players.push({
      id: socket.id,
      persistentId: pid,
      name,
      color,
      avatar: avatar || '😎',
      isBot: false,
      disconnected: false
    });

    socket.join(code);
    socket.roomCode = code;
    socket.persistentId = pid;

    socket.emit('roomJoined', {
      roomCode: code,
      playerId: socket.id,
      hostId: room.hostId,
      players: sanitizePlayers(room.players),
      fastMode: room.fastMode,
      teamMode: room.teamMode
    });
    io.in(code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

  socket.on('updateRoomSettings', (payload = {}) => {
    const { fastMode, teamMode } = payload || {};
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted) return;
    if (typeof fastMode === 'boolean') room.fastMode = fastMode;
    if (typeof teamMode === 'boolean') room.teamMode = teamMode;
    io.in(room.code).emit('roomSettingsUpdated', {
      fastMode: room.fastMode,
      teamMode: room.teamMode
    });
  });

  socket.on('addBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted || room.players.length >= 4) return;

    const botNumber = room.players.filter(p => p.isBot).length + 1;
    const color = COLOR_ORDER[room.players.length];

    room.players.push({
      id: `bot_${Date.now()}_${botNumber}`,
      persistentId: null,
      name: BOT_NAMES[botNumber - 1] || `Bot ${botNumber}`,
      avatar: BOT_AVATARS[botNumber - 1] || '🤖',
      color,
      isBot: true,
      disconnected: false
    });

    io.in(room.code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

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

  socket.on('startGame', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can start the game.' });
      return;
    }
    if (room.teamMode && room.players.length !== 4) {
      socket.emit('error', { message: 'Team 2v2 needs 4 players (add bots to fill seats).' });
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players (or add a bot) to start.' });
      return;
    }

    startNewMatch(room);
  });

  socket.on('requestRematch', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameOver) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    if (!room.rematchReady) room.rematchReady = new Set();
    room.rematchReady.add(socket.id);

    const connectedHumans = room.players.filter(p => !p.isBot && !p.disconnected);
    const readyHumans = connectedHumans.filter(p => room.rematchReady.has(p.id));

    io.in(room.code).emit('rematchUpdate', {
      readyCount: readyHumans.length,
      neededCount: connectedHumans.length,
      readyNames: readyHumans.map(p => p.name)
    });

    if (connectedHumans.length > 0 && readyHumans.length >= connectedHumans.length) {
      startNewMatch(room);
    }
  });

  socket.on('rollDice', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver || room.isAnimatingMove) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer) return;
    if (currentPlayer.id !== socket.id) {
      // Self-heal client turn state instead of leaving die stuck
      socket.emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(currentPlayer),
        controlledColor: getControlledColor(room, currentPlayer.color)
      });
      return;
    }
    if (room.diceRolled) {
      // Self-heal client by re-sending valid moves if player missed them
      const ctrlColor = getControlledColor(room, currentPlayer.color);
      const validMoves = getValidMoves(room, ctrlColor, room.diceValue);
      if (validMoves.length > 0) {
        const isAuto = areMovesEquivalent(room.tokens[ctrlColor] || [], validMoves);
        socket.emit('validMoves', {
          moves: isAuto ? [validMoves[0]] : validMoves,
          autoMove: isAuto,
          controlledColor: ctrlColor
        });
      }
      return;
    }

    handleRollDice(room, currentPlayer);
  });

  // Explicit state resync (used when client detects a stalled die or reconnects)
  socket.on('syncState', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;
    const curP = room.players[room.currentPlayerIndex];
    const ctrlColor = curP ? getControlledColor(room, curP.color) : 'red';
    socket.emit('gameStarted', {
      players: sanitizePlayers(room.players),
      tokens: room.tokens,
      currentPlayerIndex: room.currentPlayerIndex,
      controlledColor: ctrlColor,
      fastMode: room.fastMode,
      teamMode: room.teamMode,
      pinCount: getPinCount(room),
      diceValue: room.diceValue,
      diceRolled: room.diceRolled,
      reconnected: true
    });
    if (curP && curP.id === socket.id && room.diceRolled && room.diceValue) {
      const validMoves = getValidMoves(room, ctrlColor, room.diceValue);
      if (validMoves.length > 0) {
        const isAuto = areMovesEquivalent(room.tokens[ctrlColor] || [], validMoves);
        socket.emit('validMoves', {
          moves: isAuto ? [validMoves[0]] : validMoves,
          autoMove: isAuto,
          controlledColor: ctrlColor
        });
      }
    }
  });

  socket.on('moveToken', (payload = {}) => {
    const { tokenIndex } = payload || {};
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver || room.isAnimatingMove) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) return;
    if (!room.diceRolled) return;

    handleMoveToken(room, currentPlayer, tokenIndex);
  });

  socket.on('chatMessage', (payload = {}) => {
    const { message } = payload || {};
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    const text = String(message || '').trim().slice(0, 200);
    if (!text) return;

    io.in(socket.roomCode).emit('chatMessage', {
      playerName: player.name,
      playerColor: player.color,
      avatar: player.avatar || '😎',
      message: text
    });
  });

  socket.on('leaveRoom', () => handleLeaveSocket(socket, true));
  socket.on('disconnect', () => handleLeaveSocket(socket, false));
});

// ─── Health check ───────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', rooms: rooms.size, time: new Date() });
});

// ─── Start Server ───────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 Ludo server running at http://localhost:${PORT}`);
});
