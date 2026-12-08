<p align="center">
  <img src="design-system/logo/colony7-wordmark-1200.png" alt="Colony 7" width="560">
</p>

<p align="center"><b>A cozy little dome. What could go wrong?</b></p>

**Colony 7** is a daily community game for Reddit, built on the Reddit Developer Platform (Devvit Web) with three.js. Your subreddit shares one small colony under a glass dome on Mars. Solar storms and everyday wear keep breaking its systems, and the colony only stays alive if its colonists show up and fix things together.

> Status: in development for Reddit's *Game of the Day* hackathon (Dec 2026). Sections marked *(planned)* are not built yet.

---

## How to play

1. **Open the Colony 7 post** in the subreddit and tap to enter the colony. You appear as your own Reddit avatar (or a colonist in a coloured jumpsuit if you don't have one).
2. **Walk around town** with the joystick (phone) or WASD / arrow keys (desktop).
3. **Walk up to anything that's broken.** A prompt pops up ("Power Station is failing · tap to repair"). Tap it to start the job.
4. **Do the job** — a 10–20 second mini-game. Harder faults pay more.
5. **Earn credits**, keep your daily streak going, and climb **Crew of the Day** on the command tower.
6. **Come back tomorrow.** The colony wears down over time, and solar storms can hit at any moment. Check the forecast on the town board.

### The jobs *(planned)*
| Job | System | What you do |
|---|---|---|
| Reroute | ⚡ Power grid | Rotate tiles to reconnect the power |
| Filter swap | 💨 Oxygen | Swap the clogged filter, then pump to the right pressure |
| Balance | ❤️ Life support | Keep heat and water in the green zone |
| Robot reboot | 🤖 Robots | Fix sparking panels and enter the reboot code |
| Supply delivery | 📦 Cargo | Carry crates from the cargo bay to where they're needed |

### What makes it a daily game
- **Shared colony:** every subreddit has one colony; everyone's repairs count toward the same systems.
- **Solar storms** strike at random and are forecast on the town board. After a storm, Vela (the colony director) tells you what broke.
- **Steady wear:** with no one maintaining it, the colony runs down in about a day.
- **Shared Mars clock:** the whole colony goes through morning, the blue Mars sunset and night together.
- **Live neighbours:** see other colonists walking around and fixing things in real time.

### Controls
| | Phone | Desktop |
|---|---|---|
| Move | Joystick (bottom-left) | WASD / arrow keys |
| Interact | Action button (bottom-right) or tap the prompt | E / Space |

---

## Built with
- **Devvit Web** (Reddit Developer Platform): Hono server, Redis, scheduler, realtime
- **three.js** + TypeScript + Vite
- Design system in [`design-system/`](design-system/README.md): colours, type, components, icons, logo

## Development
Requires Node 24+.

```bash
npm install
npm run login      # log in to Reddit (devvit)
npm run dev        # playtest in your dev subreddit
npm run deploy     # type-check, lint and upload (does NOT publish)
npm run test:unit  # unit tests for game logic
```

Project docs: [`docs/Build Plan.md`](docs/Build%20Plan.md) (game design and scope) and [`AGENTS.md`](AGENTS.md) (rules for working in this repo).

## Project structure
```
src/client/      three.js game: world, avatars, jobs, UI
src/server/      Devvit server: colony state, economy, scheduler, menu actions
src/shared/      types shared by client and server
design-system/   tokens, components, icons, logo, characters, fonts
docs/            build plan
```

---

## Credits and licences
| Asset | Author | Licence |
|---|---|---|
| Colony 7 logo, icons, default colonist, UI design | Colony 7 | Original work for this project |
| Pingsan (logo font) | Khurasan | Free for personal and commercial use |
| Fredoka, Nunito (UI fonts) | Google Fonts | SIL Open Font License 1.1 |
| three.js | three.js authors | MIT |
| Devvit three.js starter template | Reddit Inc. | BSD-3-Clause (see [`LICENSE`](LICENSE)) |
| *3D models (in `public/models/`, recolored in code)* | Kenney Space Kit, Space Station Kit, Modular Space Kit, Nature Kit (kenney.nl, CC0) + Quaternius Ultimate Space Kit (quaternius.com, CC0) | CC0, copied per-model; see pack `License.txt` files in `assets-source/` |
| *Mars ground textures (`public/textures/mars/`)* | "Arid ground textures" by pansapiens (OpenGameArt, CC0) | CC0, downscaled from 2048px sources in `assets-source/textures/` |
| *Mars globe (`public/models/mars/mars.glb`, `public/textures/mars-globe.jpg`)* | TODO: Mars globe licence — source not recorded, do not guess | Licence unverified; replace or confirm before reusing outside this project |

Snoovatars shown in the game belong to their Reddit users and are loaded from Reddit at runtime.
