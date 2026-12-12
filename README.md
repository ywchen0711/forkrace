# 岔路狂飆 · Fork Racers

A pixel-art kart racing game with a chase view (perspective ground drawn by a shader, sprites as billboards — see js/mode7.js) for the browser. Up to 4 people race online with a room code, and computer drivers fill the grid to 12 cars.

Play: https://ywchen0711.github.io/forkrace/

- **Six maps full of forks**. Three loops raced for 2–5 laps — 松林峽谷 (pine canyon, with a hairpin), 霓虹港灣 (neon harbour at night, city-block zigzag), 熔岩沙丘 (lava dunes, zigzag) — and three A→B runs from a start to a finish line — 林道長征 (forest serpentine), 港灣夜奔 (harbour zigzag), 火山長征 (a spiral in to the volcano). Most sections split into two or three routes (paved, dirt, bridges, piers), and each map has secret shortcuts that only open during an event.
- **Random events** every 11–18 seconds: rockfall, a road closed by a fallen tree or roadworks, deer / crabs / camels crossing, item rain, fog, rain (slippery), sandstorm (wind), tailwind, an oil tanker spill, a lava eruption, a tornado, an earthquake, and the secret shortcut opening.
- **Items**: 渦輪 turbo, 油桶 oil slick, 追蹤火箭 homing rocket, 泡泡護盾 bubble shield, 煙霧彈 smoke, 磁鐵 magnet, 彈簧 spring (jump over everything), 釘刺 spikes. Cars at the back get the stronger items.
- **Four cars**: 拉力車 balanced, 沙灘車 good off-road, 小貨卡 heavy, 方程式 fastest on tarmac. Twelve colours.
- **Phones**: the car accelerates by itself; steer with the buttons at the bottom left, item and brake at the bottom right. Landscape only.

## Online play

The host's browser is the room. Friends type the four-letter code on the title screen. Browsers connect directly over WebRTC through [PeerJS](https://peerjs.com/)'s free public broker; there is no game server. The host runs the computer cars, rockets, hazards, item boxes and events and sends a snapshot 15 times a second; every player drives their own car and reports it back. A few strict networks (some schools and offices) block direct connections; solo play always works.

## Code

| File | What it does |
|---|---|
| `js/tracks.js` | The six maps: junctions, fork specs expanded into routes, pits, decor, events |
| `js/track.js` | Smoothed routes, lap progress (forks are compared fairly), nearest-road lookup, drawing the map |
| `js/race.js` | The race scene: driving, computer drivers, items, events, network sync, HUD, touch buttons |
| `js/net.js` | Rooms over PeerJS |
| `js/ui.js` | Title, room, results screens |
| `js/game.js` | Loads art and sound, starts Phaser |

Tests (Chrome + puppeteer-core): `tools/solotest.mjs` (a solo race), `tools/evtest.mjs` (every event on a map), `tools/mptest.mjs` (host + guest online), `tools/phonetest.mjs` (landscape phone with touch), `tools/preview.html` (all maps), `tools/mapcheck.mjs` (roads of different sections that run too close), `tools/mapfix.mjs` (searches fork sides to clear those), `tools/runtest.mjs` (a solo race to the end), `tools/keytest.mjs` (real key presses).

Art, music and sound effects were made with PixelLab. Uses Phaser 3.80 and PeerJS 1.5.
