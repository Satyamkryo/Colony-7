# Colony 7 — World Layout Spec (hex dome)

Read this whole file before writing code. Build it in the 3 phases at the bottom and STOP after each phase for review with screenshots. Do not improvise layout numbers: every position below is final unless the reviewer changes it.

Reference look: Surviving Mars dome seen from above. Red Mars ground, a flat dome floor, grey asphalt roads with white sidewalks, green rounded lawn lots between the roads, a solid ring around the dome edge.

---

## 0. Conventions

- Units are metres. x = east, z = south. y = up.
- **Bearing** b in degrees: 0 = north (−z), 90 = east (+x), 180 = south (+z), 270 = west.
- Helper (put in `world/layout.ts`):
  ```ts
  export function polar(r: number, bearingDeg: number): [number, number] {
    const a = (bearingDeg * Math.PI) / 180;
    return [r * Math.sin(a), -r * Math.cos(a)]; // [x, z]
  }
  /** rotationY that turns a model's +z front toward the dome centre. */
  export function faceCentre(x: number, z: number): number {
    return Math.atan2(-x, -z);
  }
  ```
- Some models' fronts are not +z. Keep a `FRONT_OFFSET: Record<modelPath, number>` (radians, default 0) and add it to rotationY. Fill it in Phase 2 by looking, not guessing.
- Colours: design tokens only.
  - Mars ground: mars rust `#b4532a`
  - Dome floor / sidewalks / plaza: cream-50 `#fff8ec`
  - Asphalt: ink-600 `#5b6473`
  - Lawns: leaf-500 `#4cbf5a`
  - Dome ring top: cream-500 `#c9ad84`; ring wall: ink-600
- All world data lives in `town.ts` (data only). `scene.ts` only builds meshes from it.

## 1. Delete first

Remove from `town.ts` / `scene.ts`:
- the old square ring road, avenues, spurs, LAWNS discs
- all random scatter (`GREENERY` generator, grass tufts, tree belt)
- the cream FLOOR disc and the green floor
- all current building placements (keep the `Building` type, ids, names, systems, `models.ts` scale table, normalisation and chunked instancing)

Keep: server backbone, Town Board UI, prompts system, avatar, billboard, camera code.

## 2. Ground layers (bottom → top)

| Layer | Geometry | y | Colour |
|---|---|---|---|
| Mars | Plane 1200 × 1200 | 0 | mars rust |
| Dome floor | Circle r = 100, 128 segments | 0.02 | cream-50 |
| Asphalt roads | see §3 | 0.03 | ink-600 |
| Lawn lots | see §4 | 0.04 | leaf-500 |
| Plaza paving | Circle r = 18 | 0.035 | cream-50 |
| Plaza centre pad | Circle r = 8 | 0.04 | ink-600 |
| Blob shadows | | 0.06 | black 22 % |

The white sidewalks are NOT separate meshes: they are the dome floor showing between asphalt and lawn. That only works if lots stay inset from roads (§4).

## 3. Roads (asphalt)

Constants: `ROAD_W = 8` (spokes), `RING_W = 7` (rings), `SIDEWALK = 2.5`.

- **6 spokes**: straight strips from r = 18 to r = 86, at bearings 0, 60, 120, 180, 240, 300. Width 8.
- **South spoke extension**: the 180° spoke continues from r = 86 to r = 92 (leads onto the Viewing Deck).
- **Inner ring road**: annulus centre-line r = 50, width 7 (`RingGeometry(46.5, 53.5, 128)`).
- **Perimeter road**: annulus centre-line r = 86, width 7 (`RingGeometry(82.5, 89.5, 128)`).
- Dashed white centre line on the 6 spokes only: dashes 2.2 m long, 0.35 m wide, every 5 m, cream-50, y 0.045.
- Between r = 89.5 and r = 100 is sidewalk (dome floor showing).

## 4. Lawn lots (green, rounded)

12 lots = 6 sectors × 2 bands. Sector k spans bearings `[60k, 60k + 60]`, k = 0..5.

- **Inner band** lots: r from 18 to 46.5.
- **Outer band** lots: r from 53.5 to 82.5.
- Inset from every road edge by `SIDEWALK` (2.5 m) and from the plaza edge by 2.5 m.
  - Effective radii: inner lot r ∈ [20.5, 44], outer lot r ∈ [56, 80].
  - Side edges run parallel to the spokes, offset `d = ROAD_W/2 + SIDEWALK = 6.5` m from the spoke centre-line.

Shape algorithm (`lotShape(rIn, rOut, b1, b2, d = 6.5, corner = 4)`):
1. At radius r the offset line crosses at angle `asin(d / r)` from the spoke. Inner arc spans bearings `[b1 + asin(d/rIn), b2 − asin(d/rIn)]`, outer arc spans `[b1 + asin(d/rOut), b2 − asin(d/rOut)]` (convert asin result from radians to degrees).
2. Polygon = inner arc points (12 samples, b1 → b2), then outer arc points (24 samples, b2 → b1). The two straight sides close it and are parallel to the spokes.
3. Round the 4 corners with radius 4 m (replace each corner vertex with a quadratic curve between points 4 m back along each edge).
4. Build a `THREE.Shape` in (x, −z) coordinates, `ShapeGeometry`, rotate −π/2 about X, so shape-y maps to world −z. Check one lot lands in the right sector before doing all 12.
5. All 12 lots in ONE merged geometry (or one InstancedMesh is not possible here, so merge with `BufferGeometryUtils.mergeGeometries`): 1 draw call.

## 5. Dome ring + airlocks

- **Ring wall**: open `CylinderGeometry(100.5, 100.5, 1.4, 128, 1, true)`, y centre 0.7, ink-600, `side: DoubleSide`.
- **Ring cap**: `RingGeometry(99.5, 102, 128)` flat at y 1.4, cream-500.
- **Outer foot**: `RingGeometry(102, 104, 128)` at y 0.03, ink-600 (grounds it on Mars).
- **4 airlock pods** on the ring at bearings 45, 135, 225, 315, r = 101: a box 5 × 3 × 6 m (long side radial), ink-600 body, cream-500 roof strip. Use a KayKit base piece instead if one fits.
- No glass dome mesh. The camera is inside; the ring is the dome edge.
- Player clamp: circle r = 96. Camera target clamp: r = 90.

## 6. Building slots (final positions)

`pos = polar(r, bearing)`; `rotationY = faceCentre(pos) + FRONT_OFFSET[model]`. Prompt spot: from the building toward the centre, at distance `collision.r + 3`, radius 4–5.

| id | r | bearing | pos [x, z] | collision r |
|---|---|---|---|---|
| command-tower | 0 | – | [0, 0] | 8 (faces south: rotationY = π, board on its south side, prompt at [0, 13]) |
| power-station | 68 | 316 | [-47.2, -48.9] | 9 |
| life-support | 68 | 344 | [-18.7, -65.4] | 8 |
| oxygen-plant | 68 | 16 | [18.7, -65.4] | 8.5 |
| comms dishes (decor, 2 dishes 7 m apart, tangential) | 70 | 44 | [48.6, -50.4] | 2 each |
| hab-a | 68 | 72 | [64.7, -21.0] | 4.5 |
| hab-b | 68 | 90 | [68.0, 0] | 4.5 |
| hab-d | 68 | 108 | [64.7, 21.0] | 4.5 |
| cargo-bay | 70 | 140 | [45.0, 53.6] | 10 |
| storage | 66 | 164 | [18.2, 63.4] | 4 |
| greenhouse | 68 | 196 | [-18.7, 65.4] | 8.5 |
| farm plots (decor: 3 × 3 crop rows + fence) | 66 | 222 | [-44.2, 49.0] | 0 |
| repair-shop | 68 | 256 | [-66.0, 16.5] | 7.5 |
| hab-c | 68 | 284 | [-66.0, -16.5] | 4.5 |
| med-bay | 34 | 30 | [17.0, -29.4] | 5.5 |
| shop | 34 | 90 | [34.0, 0] | 4.5 |
| cafe | 34 | 150 | [17.0, 29.4] | 4.5 (table + 2 chairs 6 m toward centre) |
| viewing-deck | 92 | 180 | [0, 92] | 0 (5 floor tiles across, rail on the south edge, facing south) |

Inner lots at bearings 210, 270, 330 are parks (no buildings).

Multi-part buildings (power, oxygen, cargo, greenhouse): keep part offsets local to the building, rotated with it; the whole group faces the centre.

### 6.1 Which models each building uses (FINAL — reviewer-set)

KayKit path: `assets-source/3d/KayKit_Space_Base_Bits/KayKit_Space_Base_Bits_1.0_FREE/Assets/gltf/` → copy each used `.gltf` + `.bin` + `spacebits_texture.png` into `public/models/kaykit/`.

**KayKit rules**
- **No footprint recentring for KayKit.** Their pivots are already centred (bbox centre within 0.1 source units); recentring by bbox shifts pods off their roofs because door bulges skew the box. For any path under `models/kaykit/`: ground only (`-box.min.y`), keep pivot x/z.
- **Front = +z** for all `basemodule_*` (the door bulge is on +z: bbox centre z is +0.05 to +0.10). Exception: `basemodule_D` is wider on x (2.44) than z (2.14) because of side tanks. Look at it: if its door is on ±x, set `FRONT_OFFSET` ±π/2 so the door faces the centre. Report which.
- **Roofs** (`roofmodule_*`): same rotationY as the pod under them, local offset `[0, 0.9 × podScale, 0]` (pod top is 1.0 source unit, roof sinks 0.1 into it as designed). Roofs use the same scale as their pod.
- **Depots / containers / cargo**: no meaningful front. Rotate so the stacked crates sit on the side away from the road.

**Scale reference**: pods at scale 5 → ~11 m wide, 5 m tall; a 2.2 m colonist fits the door.

| Building | Pieces (local offset x, y, z in metres; extra rotY) | Scale | collision r |
|---|---|---|---|
| command-tower | KayKit `basemodule_E` (the gold-dome pod) at [0,0,0]; KayKit `lights` at [-9,0,6] and [9,0,6]; Kenney `display-wall-wide` (Town Board) at [0,0,10] | E: 7 (~15.5 m wide, 11.5 m tall); lights: 5 | 8.5 |
| life-support | KayKit `basemodule_D` + `roofmodule_base` at [0, 4.95, 0] | 5.5 | 6.5 |
| hab-a | `basemodule_A` + `roofmodule_solarpanels` at [0, 4.5, 0] | 5 | 6 |
| hab-b | `basemodule_B` + `roofmodule_cargo_A` at [0, 4.5, 0] | 5 | 6 |
| hab-c | `basemodule_C` + `roofmodule_cargo_B` at [0, 4.5, 0] | 5 | 6 |
| hab-d | `basemodule_A` + `roofmodule_cargo_C` at [0, 4.5, 0], roof extra rotY π/2 | 5 | 6 |
| repair-shop | `basemodule_garage`; `spacetruck` at [4, 0, 9], rotY 0.3 | garage 5.5; truck 5 | 7 |
| shop | `basemodule_C`; `cargo_A` at [3, 0, 6] and [4.3, 0, 6.6] rotY 0.4 | pod 4.5; cargo 4 | 5 |
| power-station | `solarpanel` ×4 at [-3.2,0,-5], [3.2,0,-5], [-3.2,0,-1.5], [3.2,0,-1.5]; `windturbine_tall` ×2 at [-7,0,5], [7,0,5] | panels 6; turbines 5 (15 m tall) | 9 |
| cargo-bay | `cargodepot_A` at [0,0,0]; `cargo_A_stacked` at [8,0,5]; `cargo_B_packed` at [-7.5,0,6] and [-6,0,7.2] rotY 0.5 | depot 6; stacked 4; packed 4 | 9 |
| storage | `cargodepot_B` at [0,0,0]; `containers_A` [-4,0,6], `containers_B` [-1.5,0,6.5], `containers_C` [1.5,0,6.5], `containers_D` [4,0,6] | depot 5; containers 5 | 6 |
| oxygen-plant | Kenney (keep current) | as now | 8.5 |
| greenhouse | Kenney `hangar_roundGlass` + crops (keep current) | as now | 8.5 |
| med-bay | Quaternius `GeodesicDome` + Kenney `bed-single` (keep current) | as now | 5.5 |
| cafe | Quaternius `House_OpenBack` + table/chairs (keep current) | as now | 4.5 |
| viewing-deck | Kenney balcony floor/rail (keep current) | as now | 0 |
| comms dishes | Kenney `satelliteDish_large` ×2 (keep current) | as now | 2 each |
| farm plots | Kenney crops + fence (keep current) | as now | 0 |
| **Outside (Phase 4)** | `landingpad_large` + `lander_A`, `lander_B` SE r≈130; `drill_structure` + `terrain_mining` NW r≈140 (ice mine); `rocks_A/B`, `rock_A/B` r 105–180 | pad 8; landers 6; drill 6; rocks 4–8 | – |
| **Greenery** | Kenney nature kit only | per `models.ts` | – |

Offsets are local (rotated with the building, which faces the centre via `faceCentre` + `FRONT_OFFSET`). If anything clips a road, a lot edge or another piece, report it with a screenshot; don't move it yourself.

## 7. Greenery, lamps, benches (no randomness)

Deterministic, rule-based placement. No scatter outside lots; nothing on asphalt or sidewalks.

- **Park lots (inner 210/270/330)**: trees on a ring inset 3 m from the lot edge, one every 9 m along the edge; 2 benches facing the lot centre; 4 flower clusters (3 flowers each) around the lot centre at 5 m; 4 bushes between trees on the plaza side.
- **Building lots**: trees only along the outer arc (r = 77, every 10 m) as a backdrop, plus 1 tree in each gap between buildings. Keep 4 m clear around every collision circle and prompt circle.
- **Plaza**: 4 flower beds (r = 2.5 lawn discs) at r = 13, bearings 30, 150, 210, 330; 6 benches at r = 12 facing the centre at bearings 0, 60, 120, 180, 240, 300 (on the paving, off the spoke lines); 6 lamps at r = 16.5, bearings 30, 90, 150, 210, 270, 330.
- **Lamps**: on sidewalks only. Spokes: both sides, offset 5.2 m from the centre-line, every 15 m from r = 25 to r = 80. Ring roads: outer sidewalk, every 12°, offset 4.7 m outside the road centre-line.
- Tree trunks get colliders r = 0.7. Lamps and benches: no collider.

## 8. Lighting + materials (fixes the black buildings)

1. In `loader.ts`, for every loaded mesh with `MeshStandardMaterial`: `metalness = 0`, `roughness = 0.8`.
2. `scene.environment = PMREMGenerator.fromScene(new RoomEnvironment()).texture` once at world build.
3. Day key in `sky.ts`: hemi 1.1, sun 2.0. Evening and night must stay readable (lawns still visibly green at night).
4. Debug override: `?phase=day|sunset|night` URL param forces the sky phase. **All review screenshots in day.**
5. Fog: near 60, far 160, colour = background, so the Mars outside fades gently. No tree belt.

## 9. Performance budget

- Draw calls < 150, triangles < 150k, 50+ fps on phone.
- Ground: Mars, floor, roads (merged), lots (merged), plaza, ring parts, dashes (instanced) ≈ 10 draw calls total.
- Models stay chunk-instanced via `WORLD_CHUNK`.

## 10. Phases (stop and report after each)

**Phase 1 — Ground only.** §1–§5 and §8. No buildings, no greenery.
Report: top-down screenshot (temporary debug camera, y = 260, looking straight down) + one follow-cam screenshot at the plaza, both in day, + draw calls/triangles.

**Phase 2 — Buildings.** §6. Report: a screenshot per district (north utilities, east habs, south cargo/greenhouse/deck, west repair, plaza) + a list of models that face the wrong way with the FRONT_OFFSET you set.

**Phase 3 — Greenery, lamps, benches.** §7. Report: same screenshots + perf numbers + every prompt tested (walk into each, GO works, Board opens).

## Don'ts

- Don't invent positions, sizes or colours not in this file. If something doesn't fit, report it with a screenshot.
- Don't touch server code, Town Board, billboard/tag, or prompts logic beyond reading the new slot data.
- Don't commit without the reviewer's OK. No AI co-author lines in commits.

---

## 11. Realistic look (Phase 4: after Phase 3 is approved)

Goal: grounded, Surviving-Mars-like realism. Muted, slightly desaturated colours; the realism comes mostly from lighting (§11.1), then materials (§11.2), then the ground texture (§11.3). Add this palette to `design-system/tokens.json` under a new `world` group first, then reference only those tokens.

### 11.1 Renderer + lighting
- `renderer.outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`, `toneMappingExposure = 1.0`.
- All world materials `MeshStandardMaterial` (no Lambert). `scene.environment` = RoomEnvironment PMREM (from §8), `environmentIntensity` 0.6.
- Sun: warm `#FFE3C2`, intensity 2.4, from ~40° elevation. Hemi: top colour `#D9A27A`, ground `#7A3A22`, 0.6.
- Shadows (try, keep only if perf holds): sun `castShadow`, shadow map 1024 (2048 desktop), shadow camera ±40 m box that follows the player, `bias -0.0005`. Buildings + trees cast, ground/roads/lots receive. Drop the blob shadows under anything that casts a real one. If phone fps < 50, turn shadows off on mobile only.
- Fog + background colour by phase (there is no sky mesh; this only tints distant ground and fills the clear colour): day `#D9A27A`, sunset `#8FA6B8` (Mars sunsets are bluish), night `#1C1F2E`. Night hemi 0.7 with ground `#3A2A4A`, sun (moonlight) `#8FA8D8` 0.45.

### 11.2 Material palette (roughness / metalness)
| Role | Hex | Rough | Metal |
|---|---|---|---|
| Asphalt | #3E4248 | 0.95 | 0 |
| Road paint (dashes) | #E9E4D6 | 0.8 | 0 |
| Sidewalk concrete (dome floor) | #D8D2C4 | 0.9 | 0 |
| Plaza paving | #CFC6B4 | 0.85 | 0 |
| Lawn | #5E8F3E | 1.0 | 0 |
| Dome ring metal | #9C6B4A | 0.45 | 0.6 |
| Ring wall / airlocks dark | #3B4048 | 0.6 | 0.3 |
| Hull white (main building colour) | #E6E3DC | 0.6 | 0 |
| Panel grey | #A9ADB2 | 0.55 | 0.1 |
| Dark trim | #3B4048 | 0.6 | 0.2 |
| Bare metal (frames, pipes, tanks) | #8A8F96 | 0.4 | 0.7 |
| Mission orange (accent, max ~10 % of a building) | #D9692B | 0.6 | 0 |
| Hazard yellow (stripes, small details only) | #D8A31A | 0.6 | 0 |
| Window glass | #6E8FA6 | 0.1 | 0.2 (opacity 0.85) |
| Greenhouse glass | #9FC3B8 | 0.1 | 0 (opacity 0.4, depthWrite false) |
| Solar cell | #1F2B3D | 0.25 | 0.3 |
| Foliage / foliage light | #3F6B2E / #6FA24A | 0.9 | 0 |
| Bark | #5A4230 | 1.0 | 0 |
| Lamp pole / light | #4A4F57 / emissive #FFD9A0 | 0.5 / – | 0.4 / – |

Rule of thumb for buildings: 70 % hull white, 20 % panel grey + dark trim, 10 % orange/yellow accents. No saturated blue, teal or bright yellow walls.

**Recolour the current packs (Kenney + Quaternius, no KayKit):** these models use plain per-material colours, not texture atlases, so recolour by material.
1. Write `tools/list-materials.mjs`: for every GLB in `public/models/`, print each material name and its current base colour. Send the list to the reviewer.
2. The reviewer maps each material name to a role in the table above.
3. Put that mapping in `world/palette.ts` as `MATERIAL_ROLE: Record<materialName, role>`. `loader.ts` applies role colour, roughness and metalness on load. Anything unmapped keeps its colour but gets metalness 0 / roughness 0.8 and is logged once.
Do not edit the GLB files.

**KayKit (Space Base Bits FREE) buildings:** these sample colour from one atlas PNG (`Assets/textures`), so recolour the atlas, not materials.
1. Use the `gltf/` versions (copy each used `.gltf` + its `.bin` + the atlas PNG into `public/models/kaykit/`). Add them to `MODEL_SCALE` like the other packs.
2. Write `tools/list-atlas-swatches.mjs`: print every distinct swatch colour in the atlas with its pixel region and save a contact sheet PNG. Send it to the reviewer, who maps each swatch to a role.
3. Write `tools/recolour-atlas.mjs`: repaint each swatch region with its mapped hex into `public/models/kaykit/colony7_atlas.png`. Point the KayKit materials at it. Keep the original atlas untouched.

### 11.3 Mars ground texture (outside the dome only)
Source (CC0): **"Arid ground textures" by pansapiens, OpenGameArt** — use `red_earth_03` (albedo) + `red_earth_03_n` (normal). Alternative: Poly Haven `red_sandstone_pavement` (CC0, too paved-looking up close, fine at distance).
- Downscale to **1024 × 1024** albedo (JPG q80) and **512 × 512** normal (PNG) → `public/textures/mars/`. Keep total under 600 KB.
- `wrapS/T = RepeatWrapping`, repeat every **10 m** (`repeat = planeSize / 10`). `colorSpace = SRGBColorSpace` on albedo only. `anisotropy = renderer.capabilities.getMaxAnisotropy()` capped at 4.
- Tint toward Mars: material `color = #C77A4E` multiplies the texture so it reads ochre-rust, not Earth-brown.
- Kill visible tiling: in `onBeforeCompile`, multiply albedo by a low-frequency value noise (period ~70 m, ±12 %) — or a second sample of the same texture at 1/7 scale blended 30 %.
- Scatter 40–60 rocks (Kenney/KayKit rocks recoloured basalt `#5E3524`) outside the ring between r 105 and 180 for depth.
- Credit line in README (optional for CC0, but do it): "Arid ground textures by pansapiens (OpenGameArt, CC0)".

Report for Phase 4: same district screenshots, day + sunset + night, fps on phone with shadows on and off.
