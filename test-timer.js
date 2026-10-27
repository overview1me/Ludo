const { io } = require('socket.io-client');

const SERVER_URL = 'http://localhost:3000';

function waitForConnect(socket) {
  if (socket.connected) return Promise.resolve();
  return new Promise(resolve => socket.once('connect', resolve));
}

async function testTimerAndAutoRoll() {
  console.log('🧪 Starting 7-Second Turn Timer & Auto-Roll Test...\n');

  const p1 = io(SERVER_URL);
  const p2 = io(SERVER_URL);

  await waitForConnect(p1);
  const roomData = await new Promise(res => {
    p1.once('roomCreated', res);
    p1.emit('createRoom', { playerName: 'Alice' });
  });
  const roomCode = roomData.roomCode;
  console.log(`✅ Room ${roomCode} created by Alice`);

  await waitForConnect(p2);
  await new Promise(res => {
    p2.once('roomJoined', res);
    p2.emit('joinRoom', { roomCode, playerName: 'Bob' });
  });
  console.log(`✅ Bob joined room ${roomCode}`);

  // Listen for turnTimerStart on both clients
  let p1TimerReceived = false;
  let p2TimerReceived = false;
  let timerDuration = 0;

  p1.once('turnTimerStart', (data) => {
    p1TimerReceived = true;
    timerDuration = data.duration;
    console.log(`✅ Alice received turnTimerStart (duration: ${data.duration}s, phase: ${data.phase})`);
  });

  p2.once('turnTimerStart', (data) => {
    p2TimerReceived = true;
    console.log(`✅ Bob received turnTimerStart (synchronized to all players)`);
  });

  // Start game
  p1.emit('startGame');

  // Wait for game start & timer broadcast
  await new Promise(r => setTimeout(r, 600));
  if (!p1TimerReceived || !p2TimerReceived || timerDuration !== 7) {
    throw new Error('Timer broadcast failed or duration != 7');
  }

  // Now, Alice does NOT roll. We wait for the 7-second timer to expire.
  console.log('⏳ Waiting for 7 seconds to expire without player input...');
  const autoActionPromise = new Promise(res => p1.once('autoActionTriggered', res));
  const autoRollPromise = new Promise(res => p1.once('diceRolled', res));

  const autoAction = await autoActionPromise;
  console.log(`✅ Server autoActionTriggered event: "${autoAction.message}"`);

  const rollResult = await autoRollPromise;
  console.log(`✅ Auto-roll completed! Rolled: ${rollResult.diceValue} for player: ${rollResult.playerColor}`);

  console.log('\n🎉 7-SECOND TURN TIMER & AUTO-ROLL VERIFIED SUCCESSFULLY!');
  p1.disconnect();
  p2.disconnect();
  process.exit(0);
}

testTimerAndAutoRoll().catch(err => {
  console.error('❌ Timer test failed:', err);
  process.exit(1);
});
