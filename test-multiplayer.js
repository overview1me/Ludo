const { io } = require('socket.io-client');

const SERVER_URL = 'http://localhost:3000';

function waitForConnect(socket) {
  if (socket.connected) return Promise.resolve();
  return new Promise(resolve => socket.once('connect', resolve));
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runMultiplayerTest() {
  console.log('🧪 Starting 4-Player Multiplayer Simulation Test...\n');

  // Create 4 distinct client connections (simulating 4 devices)
  const client1 = io(SERVER_URL, { autoConnect: true });
  const client2 = io(SERVER_URL, { autoConnect: true });
  const client3 = io(SERVER_URL, { autoConnect: true });
  const client4 = io(SERVER_URL, { autoConnect: true });

  await waitForConnect(client1);
  console.log('✅ Device 1 (Alice) connected.');

  // Device 1 creates room
  let roomCode = null;
  const roomCreatedPromise = new Promise((resolve) => {
    client1.once('roomCreated', (data) => {
      roomCode = data.roomCode;
      console.log(`✅ Room Created with code: ${roomCode}`);
      resolve(data);
    });
  });
  client1.emit('createRoom', { playerName: 'Alice (Device 1)' });
  await roomCreatedPromise;

  // Device 2 joins
  await waitForConnect(client2);
  const p2Joined = new Promise(r => client2.once('roomJoined', r));
  client2.emit('joinRoom', { roomCode, playerName: 'Bob (Device 2)' });
  await p2Joined;
  console.log('✅ Device 2 (Bob) joined the room.');

  // Device 3 joins
  await waitForConnect(client3);
  const p3Joined = new Promise(r => client3.once('roomJoined', r));
  client3.emit('joinRoom', { roomCode, playerName: 'Charlie (Device 3)' });
  await p3Joined;
  console.log('✅ Device 3 (Charlie) joined the room.');

  // Device 4 joins
  await waitForConnect(client4);
  const p4Joined = new Promise(r => client4.once('roomJoined', r));
  client4.emit('joinRoom', { roomCode, playerName: 'Diana (Device 4)' });
  await p4Joined;
  console.log('✅ Device 4 (Diana) joined the room.');

  // Test Real-Time Chat Broadcast across all 4 devices
  console.log('\n💬 Testing real-time chat broadcast...');
  let chatCount = 0;
  const chatPromise = new Promise((resolve) => {
    const onChat = (data) => {
      if (data.message === 'Hello everyone from Device 2!') {
        chatCount++;
        if (chatCount === 4) resolve();
      }
    };
    client1.on('chatMessage', onChat);
    client2.on('chatMessage', onChat);
    client3.on('chatMessage', onChat);
    client4.on('chatMessage', onChat);
  });

  client2.emit('chatMessage', { message: 'Hello everyone from Device 2!' });
  await chatPromise;
  console.log('✅ Real-time chat delivered to all 4 devices simultaneously.');

  // Device 1 (Host) Starts Game
  console.log('\n🎲 Starting game...');
  let startCount = 0;
  const startPromise = new Promise((resolve) => {
    const onStart = () => {
      startCount++;
      if (startCount === 4) resolve();
    };
    client1.once('gameStarted', onStart);
    client2.once('gameStarted', onStart);
    client3.once('gameStarted', onStart);
    client4.once('gameStarted', onStart);
  });

  client1.emit('startGame');
  await startPromise;
  console.log('✅ Game started! All 4 devices synchronized state.');

  // Test turn handling and dice rolling
  console.log('\n🎲 Device 1 (Red) rolling dice...');
  const rollPromise = new Promise((resolve) => {
    client1.once('diceRolled', (data) => {
      console.log(`✅ Dice rolled: ${data.diceValue} for player: ${data.playerColor}`);
      resolve(data);
    });
  });
  client1.emit('rollDice');
  const rollData = await rollPromise;

  await sleep(1200);

  console.log('\n🎉 ALL MULTIPLAYER ROOM & GAME TESTS PASSED SUCCESSFULLY!');

  client1.disconnect();
  client2.disconnect();
  client3.disconnect();
  client4.disconnect();
  process.exit(0);
}

runMultiplayerTest().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
