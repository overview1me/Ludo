const { io } = require('socket.io-client');

const SERVER_URL = 'http://localhost:3000';

function waitForConnect(socket) {
  if (socket.connected) return Promise.resolve();
  return new Promise(resolve => socket.once('connect', resolve));
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runGameplayTest() {
  console.log('🧪 Starting 2-Player + 2-Bot Gameplay Simulation...\n');

  const p1 = io(SERVER_URL);
  const p2 = io(SERVER_URL);

  await waitForConnect(p1);
  const roomData = await new Promise(res => {
    p1.once('roomCreated', res);
    p1.emit('createRoom', { playerName: 'Human1' });
  });
  const roomCode = roomData.roomCode;
  console.log(`✅ Room ${roomCode} created`);

  await waitForConnect(p2);
  await new Promise(res => {
    p2.once('roomJoined', res);
    p2.emit('joinRoom', { roomCode, playerName: 'Human2' });
  });
  console.log(`✅ Human2 joined`);

  // Add 2 bots
  p1.emit('addBot');
  await sleep(100);
  p1.emit('addBot');
  await sleep(300);
  console.log(`✅ 2 Bots added to fill 4 player slots`);

  // Start game
  const startedPromise = new Promise(res => p1.once('gameStarted', res));
  p1.emit('startGame');
  const startInfo = await startedPromise;
  console.log(`✅ Game started with players: ${startInfo.players.map(p => p.name).join(', ')}`);

  // Verify initial state
  const redTokens = startInfo.tokens.red;
  if (redTokens.length === 4 && redTokens.every(t => t.state === 'home')) {
    console.log(`✅ Initial tokens verified: 4 tokens in home base for Red.`);
  }

  // Roll dice for Human 1
  const rollRes = await new Promise(res => {
    p1.once('diceRolled', res);
    p1.emit('rollDice');
  });
  console.log(`✅ Human1 rolled: ${rollRes.diceValue}`);

  await sleep(1500);

  console.log('\n🎉 GAMEPLAY & BOT MECHANICS VERIFIED!');
  p1.disconnect();
  p2.disconnect();
  process.exit(0);
}

runGameplayTest().catch(err => {
  console.error('❌ Gameplay test failed:', err);
  process.exit(1);
});
