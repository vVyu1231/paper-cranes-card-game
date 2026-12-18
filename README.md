# Paper Cranes — Fold & Fly

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/vVyu1231/paper-cranes-card-game/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/vVyu1231/paper-cranes-card-game/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

A washi-paper card duel against **Master Sora**. Fold origami cranes from
vermillion, indigo, gold and teal paper, match colours to trigger
**Flock Harmony**, hide behind **Guard** cranes, and unfold his flock before
he unfolds yours. Original game, art (hand-drawn SVG polygons), names and
sounds (synthesised WebAudio paper rustle) — no external assets, no network.

![Title screen](screenshots/01-title.jpg)
![Mid-duel](screenshots/02-battle.jpg)

## How to play

- You and Master Sora start with **20 Serenity**. Reduce his to 0 to win.
- **Paper** is energy: 3 on your first turn, +1 each turn up to 8, refilled
  every turn. Card costs are the gold circles.
- Click a card in your hand to fold it. Cranes join your row (max 4) and are
  **creased** — they cannot attack the turn they are played, unless **Swift**.
- Click one of your glowing cranes, then an enemy crane or Master Sora
  himself to attack. Cranes deal their **Gust** (➤) and take the defender's
  Gust back; at 0 **Fold** (♥) a crane unfolds.
- **Guard** cranes must be attacked before anything behind them.
- **Flock Harmony:** some cranes grow stronger if you already control a crane
  of the same paper colour — vermillion ●, indigo ◆, gold ▲, teal ≈.
- 16 distinct cards: cheap fledglings, guards, draw, healing rain, a targeted
  gust, a paper storm, and the legendary *Aurora, First Crane*.
- Draw a card each turn; an empty deck means growing **fatigue** damage.
- Master Sora trades favourably, respects Guard, finishes wounded cranes
  with Gust of Wind, heals when hurt, and flies at your Serenity when ahead.
  Every move is narrated in the duel log.
- Keys: `1`–`5` select a card, `Enter` play/confirm, `E` end turn,
  `H` help, `R` restart, `M` mute, `Tab` moves focus.

## Run it

Static files, no build step. Serve the folder and open the page:

```sh
node serve.ts        # then open http://localhost:8080
```

(or any static server, e.g. `python3 -m http.server -d game 8080`).

Deterministic screenshot states: `?shot=title|battle|clash|victory&seed=N`.

Logic tests (costs, summoning crease, Guard, harmony, fatigue, AI turns,
win/loss, 30 full simulated games):

```sh
node test.js
```

## Structure

- `game/index.html`, `game/style.css` — page and washi-paper styling
- `game/src/cards.js` — card definitions, colours/suits, deck, seeded RNG
- `game/src/art.js` — origami crane / suit / card-back SVG generator
- `game/src/audio.js` — WebAudio paper sounds and mute
- `game/src/ai.js` — Master Sora's step-by-step opponent logic
- `game/src/game.js` — pure rules core plus rendering and input
- `screenshots/` — title, battle, clash, victory (1280×808)
- `main.ts` + `vendor/makefun-game.ts` — make.fun hand-in (dossier builder)

## License

MIT — see [LICENSE](LICENSE).
