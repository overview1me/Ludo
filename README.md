# Ludo – Multiplayer Online Board Game

Real-time multiplayer Ludo board game built with Node.js, Express, and Socket.IO.

## Features

- 🎲 Full Ludo rules (dice rolls, token movement, captures, safe spots)
- 👥 2–4 player multiplayer rooms
- 🔄 Real-time sync via WebSocket (Socket.IO)
- 💬 In-game chat
- 📱 Responsive design (works on desktop & mobile)
- 🏆 Win detection with rankings

## Play Locally

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Game Rules

1. **Roll a 6** to bring a token out of your home base
2. **Move clockwise** around the board by the dice value
3. **Capture** opponents by landing on their token (unless on a safe spot ⭐)
4. **Roll a 6** = extra turn (but 3 sixes in a row = turn lost!)
5. **Capturing** an opponent = bonus roll
6. **Enter your home column** when you reach your entry point
7. **Exact roll** needed to reach the center and finish
8. **First player** to get all 4 tokens home wins! 🏆

## Deploy to Render

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → New → Web Service
3. Connect your GitHub repo
4. Settings:
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
   - **Instance Type:** Free
5. Deploy!

## Tech Stack

- **Backend:** Node.js + Express + Socket.IO
- **Frontend:** Vanilla JS + HTML5 Canvas
- **Real-time:** WebSocket (Socket.IO)
