# New Business Game

A web-based, multiplayer property-trading board game for 2 to 6 players, played on a 3D table.
One person creates a room and shares the 6-character code; friends join with the code and a name.

The board, pieces, dice, houses and hotels are drawn in 3D with [three.js](https://threejs.org):
drag to turn the table, pinch or scroll to zoom, tap a square for its details.
A flat 2D board is one tap away and is shown automatically on devices that cannot draw 3D.

![The 3D table](docs/screenshots/table.png)

## Play on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run play
```

Then open http://localhost:3001 in your browser.

### Play with friends on the same Wi-Fi

1. Run `npm run play` on one computer.
2. Find that computer's local IP address (Windows: `ipconfig`, Mac: System Settings > Wi-Fi > Details).
3. Friends open `http://<that-ip>:3001` on their phone or laptop and join with the room code.

To play with friends anywhere over the internet, the game needs to be hosted online (step 4 of the plan).

To try several players alone, open extra browser tabs or a private window: each tab is its own player.

## Develop

```bash
npm run dev        # server on :3001 + live-reloading site on :5173
npm test           # rules engine tests
npm run typecheck
```

## Layout

- `shared/board.ts`: the 36-square board, prices, cards
- `shared/engine.ts`: all game rules (runs on the server only, so nobody can cheat)
- `server/`: rooms, room codes, real-time Socket.io events
- `client/`: React website (home, lobby, game screens) in the Soft Clay look
- `client/src/three/`: the 3D table (`BoardScene.ts` is the scene; `layout.ts`, `shapes.ts` and `labels.ts` hold square positions, piece shapes and the printed faces)
- `client/src/components/Board2D.tsx`: the flat fallback board

Rules, board and cards are written up in the project doc "New Business Game: rules, board and tech".
