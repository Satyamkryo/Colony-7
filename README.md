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

### The jobs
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

Colony 7 is open source under the BSD-3-Clause licence. Third-party assets keep their own licences (see below).

## Credits and licences

The in-game Licenses panel renders the same list from [`src/shared/credits.ts`](src/shared/credits.ts) — the two can never drift.

### Game
| Asset | Author | Licence |
|---|---|---|
| Colony 7 logo, icons, default colonist, UI design | Colony 7 (original work) | Original work |
| COLONY 7 text wordmark (Pingsan letterforms, outlined) | Colony 7 (original work) | Original work |

### 3D models
| Asset | Author | Licence |
|---|---|---|
| Space Base Bits — habitats, cargo, storage, rover (`public/models/kaykit/`) | Kay Lousberg (KayKit) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Space Kit · Space Station Kit · Modular Space Kit · Nature Kit (`public/models/space-kit/`, `space-station-kit/`, `nature-kit/`) | Kenney ([kenney.nl](https://kenney.nl)) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Ultimate Space Kit — domes, rocks, solar panels (`public/models/quaternius/`) | Quaternius | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Mars globe (`public/models/mars/mars.glb`, from `24881_Mars_1_6792.glb`) | Source unverified | Licence unverified — replace or confirm before reusing outside this project |

Pack `License.txt` files are kept in `assets-source/` as proof.

### Textures
| Asset | Author | Licence |
|---|---|---|
| “Arid ground textures” red_earth_03 (`public/textures/mars/`, downscaled from the 2048px sources in `assets-source/textures/`) | pansapiens ([OpenGameArt](https://opengameart.org/node/33415)) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

### Audio
| Asset | Author | Licence |
|---|---|---|
| Interface Sounds — tap (`select_001`), good (`confirmation_001`), bad (`error_004`), alarm (`glitch_001`) | Kenney ([kenney.nl](https://kenney.nl)) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Sci-Fi Sounds — rocket launch (`explosionCrunch_000`) | Kenney ([kenney.nl](https://kenney.nl)) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Ambient loop (`public/audio/ambient.mp3`, byte-identical to `outer_space.mp3`) | Source unverified | Licence unverified — replace or confirm before reusing outside this project |

### Fonts
| Asset | Author | Licence |
|---|---|---|
| Pingsan — logo and big title moments (`design-system/fonts/Pingsan/`, `public/Pingsan.ttf`) | Khurasan | Free for personal and commercial use (per `LICENSE.txt`: “100% free for personal and commercial use”) — [source](https://www.fontspace.com/pingsan-font-f112393) |
| Fredoka, Nunito — UI text (loaded at runtime from Google Fonts) | Google Fonts | [SIL Open Font License 1.1](https://openfontlicense.org) |

### Code & libraries
| Asset | Author | Licence |
|---|---|---|
| three.js | three.js authors | [MIT](https://github.com/mrdoob/three.js) |
| Devvit three.js starter template | Reddit Inc. | BSD-3-Clause (see [`LICENSE`](LICENSE)) |

### Reddit content
| Asset | Author | Licence |
|---|---|---|
| Snoovatars — player avatars, loaded at runtime | Belong to their Reddit users | Shown with the player’s avatar; not redistributed |
