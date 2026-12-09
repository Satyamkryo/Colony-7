// Colony 7 dev-only transform editor (WORLD TEST debug UI — delete before
// launch, never in prod). Top view only: tap a building to select it, then
// move / rotate / scale the whole building, one field patch, or one piece,
// with live rebuild. Copy the town.ts-ready snippet and send it back for the
// real commit.
//
// Selection cycles: whole building → field patch(es) → individual pieces.
// A "field" is any cluster of crop/fence pieces within 6 m of each other
// (single-linkage on local offsets): the farm is one patch, the greenhouse
// splits into its west block and east strip automatically. Groups are derived
// live from the data, so Copy spec stays plain per-piece values that round
// trip through town.ts untouched.
//
// In-memory edits vanish on reload — town.ts stays the source of truth. The
// editor never writes files; the snippet is the deliverable.

import * as THREE from 'three';
import {
  BUILDINGS,
  DOME_R,
  LAMPS,
  promptWorldPos,
  type Building,
  type LampPost,
  type PlacedModel,
} from './world/town';
import { MODEL_SCALE } from './world/models';

export interface DevEditorApi {
  isTopActive: () => boolean;
  panPixels: (dx: number, dy: number) => void;
  groundAt: (clientX: number, clientY: number) => [number, number] | null;
  /** Live re-seat: re-writes one building's instances in place (instant). */
  applyLive: (b: Building) => void;
  /** Live re-seat: rebuilds lamp posts + globes + glow + colliders (instant). */
  applyLamps: () => void;
}

export interface DevEditor {
  resync: () => void;
}

const R2 = (v: number): number => Math.round(v * 100) / 100;
const DEG = (r: number): string => `${Math.round((((r * 180) / Math.PI) % 360) + 360) % 360}°`;
const shortName = (m: string): string => m.split('/').pop() ?? m;

function effScale(pm: PlacedModel): number {
  return pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
}

type SelMode =
  | { kind: 'whole' }
  | { kind: 'group'; index: number }
  | { kind: 'piece'; index: number };

export function setupDevEditor(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  dbgBar: HTMLElement,
  api: DevEditorApi
): DevEditor {
  const originals = new Map<string, string>();
  for (const b of BUILDINGS) originals.set(b.id, JSON.stringify(b));

  let editOn = false;
  let selected: Building | null = null;
  let mode: SelMode = { kind: 'whole' };
  let groups: PlacedModel[][] = [];
  let groupKinds: string[] = []; // 'field N' | '<short model name> ×k' parallel to groups
  let lastError: string | null = null;
  /** Lamp selection (exclusive with buildings): index into LAMPS. */
  let lampIndex: number | null = null;
  /** Last ground tap in top view: "Add lamp" drops a post here. */
  let lastTap: [number, number] | null = null;
  const originalLamps = JSON.stringify(LAMPS);

  // ── Edit toggle + panel (same debug bar as Top/Day) ──
  const editBtn = document.createElement('button');
  editBtn.textContent = 'Edit';
  editBtn.style.cssText = 'padding:10px 14px;font-size:14px;opacity:0.55;';
  dbgBar.appendChild(editBtn);

  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;right:8px;bottom:8px;z-index:30;width:260px;' +
    'background:rgba(10,10,20,0.92);color:#fff;font:12px monospace;' +
    'padding:10px;border:1px solid #888;border-radius:8px;display:none;' +
    'max-height:70vh;overflow:auto;';
  document.body.appendChild(panel);

  const out = document.createElement('pre');
  out.style.cssText =
    'max-height:150px;overflow:auto;background:#000;padding:6px;' +
    'white-space:pre-wrap;word-break:break-all;margin:6px 0 0 0;';

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), ringMat);
  selRing.rotation.x = -Math.PI / 2;
  selRing.visible = false;
  const promptRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), ringMat);
  promptRing.rotation.x = -Math.PI / 2;
  promptRing.visible = false;

  /** Patch + stack groups for the selected building, rebuilt on select.
   * Fields: crop/fence clusters that sit together (single-linkage, 6 m).
   * Stacks: 2+ loose pieces sharing one model (e.g. 4× solar panel), excluding
   * pieces already in a field patch. Domes and one-offs stay pieces. */

  /** Crop/fence clusters on local offsets. */
  function fieldClusters(b: Building): PlacedModel[][] {
    const PATCH = /crops_|fence_simple/;
    const pts = b.models.filter((pm) => PATCH.test(pm.model));
    const clusters: PlacedModel[][] = [];
    for (const pm of pts) {
      const o = pm.offset ?? [0, 0, 0];
      let placed = false;
      for (const g of clusters) {
        const near = g.some((q) => {
          const p = q.offset ?? [0, 0, 0];
          return Math.hypot(o[0] - p[0], o[2] - p[2]) < 6;
        });
        if (near) {
          g.push(pm);
          placed = true;
          break;
        }
      }
      if (!placed) clusters.push([pm]);
    }
    return clusters.filter((g) => g.length > 1);
  }

  /** Rebuild patch + stack groups for a building (void — fills groups). */
  function computeGroups(b: Building | null): void {
    groups = [];
    groupKinds = [];
    if (!b) return;
    const fields = fieldClusters(b);
    const inField = new Set(fields.flat());
    for (const g of fields) {
      groups.push(g);
      groupKinds.push(`field ${groups.length}`);
    }
    const byModel = new Map<string, PlacedModel[]>();
    for (const pm of b.models) {
      if (inField.has(pm)) continue;
      const list = byModel.get(pm.model) ?? [];
      list.push(pm);
      byModel.set(pm.model, list);
    }
    for (const [model, list] of byModel) {
      if (list.length < 2) continue;
      groups.push(list);
      groupKinds.push(`${list.length}× ${shortName(model)}`);
    }
  }

  function targetPieces(): PlacedModel[] {
    if (!selected) return [];
    if (mode.kind === 'whole') return selected.models;
    if (mode.kind === 'group') return groups[mode.index] ?? [];
    const pm = selected.models[mode.index];
    return pm ? [pm] : [];
  }

  /** World position of a piece (building rotation applied). */
  function pieceWorld(b: Building, pm: PlacedModel): [number, number] {
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    const [ox, , oz] = pm.offset ?? [0, 0, 0];
    return [b.pos[0] + ox * cos + oz * sin, b.pos[1] - ox * sin + oz * cos];
  }

  function groupCentroid(members: PlacedModel[]): [number, number, number] {
    let x = 0;
    let y = 0;
    let z = 0;
    for (const pm of members) {
      const o = pm.offset ?? [0, 0, 0];
      x += o[0];
      y += o[1];
      z += o[2];
    }
    const n = Math.max(1, members.length);
    return [x / n, y / n, z / n];
  }

  function showRings(): void {
    selRing.visible = false;
    promptRing.visible = false;
    if (!editOn) return;
    if (!scene.children.includes(selRing)) scene.add(selRing);
    if (!scene.children.includes(promptRing)) scene.add(promptRing);
    if (lampIndex !== null) {
      const lamp = LAMPS[lampIndex];
      if (!lamp) return;
      selRing.visible = true;
      selRing.scale.set(1.6, 1.6, 1);
      selRing.position.set(lamp.pos[0], 0.12, lamp.pos[1]);
      return;
    }
    if (!selected) return;
    selRing.visible = true;
    if (mode.kind === 'whole') {
      const r = selected.collision.r || 3;
      selRing.scale.set(r + 1, r + 1, 1);
      selRing.position.set(selected.pos[0], 0.12, selected.pos[1]);
      const [px, pz] = promptWorldPos(selected);
      promptRing.visible = true;
      promptRing.scale.set(selected.prompt.radius, selected.prompt.radius, 1);
      promptRing.position.set(px, 0.12, pz);
    } else {
      const members = targetPieces();
      if (members.length === 0) return;
      const [cx, , cz] = groupCentroid(members);
      const cos = Math.cos(selected.rotationY);
      const sin = Math.sin(selected.rotationY);
      const wx = selected.pos[0] + cx * cos + cz * sin;
      const wz = selected.pos[1] - cx * sin + cz * cos;
      let rad = 2;
      for (const pm of members) {
        const o = pm.offset ?? [0, 0, 0];
        rad = Math.max(rad, Math.hypot(o[0] - cx, o[2] - cz) + 2);
      }
      selRing.scale.set(rad, rad, 1);
      selRing.position.set(wx, 0.12, wz);
    }
  }

  function specText(b: Building): string {
    const lines = b.models.map((pm) => {
      const off = pm.offset ? `[${pm.offset.map(R2).join(', ')}]` : 'undefined';
      const rot = R2(pm.rotationY ?? 0);
      const sc = pm.scale !== undefined ? `, ${pm.scale}` : '';
      return `  M('${pm.model}', ${off}, ${rot}${sc}),`;
    });
    return (
      `// ${b.id} — dev-editor values (verify, paste into town.ts, run check)\n` +
      `pos: [${R2(b.pos[0])}, ${R2(b.pos[1])}],\n` +
      `rotationY: ${R2(b.rotationY)} (≈ ${DEG(b.rotationY)}),\n` +
      `models: [\n${lines.join('\n')}\n],`
    );
  }

  /** Keep roof modules seated: they mount at 0.9 × pod scale (§6.1). */
  function seatRoofs(b: Building): void {
    const pod =
      b.models.find((m) => m.model.includes('basemodule_')) ??
      b.models.find((m) => m.model.includes('models/kaykit/'));
    const podScale = pod ? effScale(pod) : 1;
    for (const pm of b.models) {
      if (pm.model.includes('roofmodule_') && pm.offset) {
        pm.offset[1] = R2(0.9 * podScale);
      }
    }
  }

  function modeLabel(): string {
    if (!selected) return '';
    if (mode.kind === 'whole') return 'whole building';
    if (mode.kind === 'group')
      return `${groupKinds[mode.index] ?? `group ${mode.index + 1}`} (${targetPieces().length} pcs)`;
    return `piece ${mode.index + 1}/${selected.models.length} ${shortName(selected.models[mode.index]?.model ?? '')}`;
  }

  function lampsSpecText(): string {
    const lines = LAMPS.map(
      (l) => `  { pos: [${R2(l.pos[0])}, ${R2(l.pos[1])}] },`
    );
    return (
      `// LAMPS — dev-editor values (verify, paste into town.ts, run check)\n` +
      `export const LAMPS: LampPost[] = [\n${lines.join('\n')}\n];`
    );
  }

  function panelRow(btns: [string, () => void][]): void {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;gap:4px;margin-top:6px;flex-wrap:wrap;';
    for (const [label, fn] of btns) {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.style.cssText = 'padding:8px 10px;font-size:13px;flex:1;';
      btn.addEventListener('click', () => void fn());
      div.appendChild(btn);
    }
    panel.appendChild(div);
  }

  function refreshLampPanel(): void {
    const idx = lampIndex;
    const lamp = idx === null ? undefined : LAMPS[idx];
    if (!lamp || idx === null) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = 'block';
    panel.innerHTML = '';
    if (lastError) {
      const err = document.createElement('div');
      err.style.color = '#ff6b6b';
      err.textContent = `REBUILD FAILED: ${lastError}`;
      panel.appendChild(err);
    }
    const title = document.createElement('div');
    title.textContent =
      `DEV lamp ${idx + 1}/${LAMPS.length} · pos [${R2(lamp.pos[0])}, ${R2(lamp.pos[1])}]`;
    title.style.fontWeight = '700';
    panel.appendChild(title);
    const hint = document.createElement('div');
    hint.style.opacity = '0.7';
    hint.textContent =
      'move = metres on the ground · tap another lamp or building to switch';
    panel.appendChild(hint);
    panelRow([
      ['N −1', () => moveLamp(0, -1)],
      ['S +1', () => moveLamp(0, 1)],
      ['W −1', () => moveLamp(-1, 0)],
      ['E +1', () => moveLamp(1, 0)],
    ]);
    panelRow([
      ['N −.2', () => moveLamp(0, -0.2)],
      ['S +.2', () => moveLamp(0, 0.2)],
      ['W −.2', () => moveLamp(-0.2, 0)],
      ['E +.2', () => moveLamp(0.2, 0)],
    ]);
    panelRow([
      ['Add at tap', () => addLamp()],
      ['Delete', () => deleteLamp()],
      ['Reset', () => resetLamps()],
    ]);
    panelRow([['Copy lamps', () => copyLamps()]]);
    out.textContent = lampsSpecText();
    panel.appendChild(out);
  }

  function refreshPanel(): void {
    if ((!selected && lampIndex === null) || !editOn) {
      panel.style.display = 'none';
      return;
    }
    if (lampIndex !== null) {
      refreshLampPanel();
      return;
    }
    if (!selected) {
      panel.style.display = 'none';
      return;
    }
    const b = selected;
    panel.style.display = 'block';
    panel.innerHTML = '';
    if (lastError) {
      const err = document.createElement('div');
      err.style.color = '#ff6b6b';
      err.textContent = `REBUILD FAILED: ${lastError}`;
      panel.appendChild(err);
    }
    const title = document.createElement('div');
    title.textContent =
      `DEV ${b.id} · ${modeLabel()} · pos [${R2(b.pos[0])}, ${R2(b.pos[1])}] · ` +
      `rot ${DEG(b.rotationY)} · scale ×${R2(targetPieces().reduce((a, pm) => Math.max(a, effScale(pm)), 0))}`;
    title.style.fontWeight = '700';
    panel.appendChild(title);
    const hint = document.createElement('div');
    hint.style.opacity = '0.7';
    hint.textContent =
      mode.kind === 'whole'
        ? 'move = metres on the ground · rot about centre'
        : mode.kind === 'group'
          ? 'the whole patch moves together · LOCAL metres'
          : 'LOCAL metres, rotated with the building';
    panel.appendChild(hint);
    const row = panelRow;
    row([
      ['◀', () => cycleMode(-1)],
      ['Whole', () => setMode({ kind: 'whole' })],
      ['▶', () => cycleMode(1)],
    ]);
    row([
      ['N −1', () => move(0, -1)],
      ['S +1', () => move(0, 1)],
      ['W −1', () => move(-1, 0)],
      ['E +1', () => move(1, 0)],
    ]);
    row([
      ['Rot −15°', () => rotate(-Math.PI / 12)],
      ['Rot +15°', () => rotate(Math.PI / 12)],
      ['Flip π', () => rotate(Math.PI)],
    ]);
    row([
      ['Scale −', () => rescale(1 / 1.25)],
      ['Scale +', () => rescale(1.25)],
      ['Reset', () => resetBuilding()],
    ]);
    row([['Copy spec', () => copySpec()]]);
    out.textContent = specText(b);
    panel.appendChild(out);
  }

  async function mutate(fn: () => void): Promise<void> {
    if (!selected) return;
    try {
      fn();
      lastError = null;
      refreshPanel();
      showRings();
      api.applyLive(selected);
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 160) : String(e);
      refreshPanel();
    }
  }

  async function mutateLamps(fn: () => void): Promise<void> {
    try {
      fn();
      lastError = null;
      refreshPanel();
      showRings();
      api.applyLamps();
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 160) : String(e);
      refreshPanel();
    }
  }

  const moveLamp = (dx: number, dz: number): Promise<void> =>
    mutateLamps(() => {
      const lamp = lampIndex === null ? undefined : LAMPS[lampIndex];
      if (!lamp) return;
      const nx = lamp.pos[0] + dx;
      const nz = lamp.pos[1] + dz;
      if (Math.hypot(nx, nz) > DOME_R - 3) return; // stay inside the dome
      lamp.pos[0] = R2(nx);
      lamp.pos[1] = R2(nz);
    });

  const addLamp = (): Promise<void> =>
    mutateLamps(() => {
      if (!lastTap) return;
      let [x, z] = lastTap;
      // Clamp the drop point just inside the dome wall.
      const maxR = DOME_R - 3;
      const d = Math.hypot(x, z);
      if (d > maxR) {
        x = (x / d) * maxR;
        z = (z / d) * maxR;
      }
      LAMPS.push({ pos: [R2(x), R2(z)] });
      lampIndex = LAMPS.length - 1;
      selected = null;
      mode = { kind: 'whole' };
    });

  const deleteLamp = (): Promise<void> =>
    mutateLamps(() => {
      if (lampIndex === null) return;
      LAMPS.splice(lampIndex, 1);
      lampIndex =
        LAMPS.length > 0 ? Math.min(lampIndex, LAMPS.length - 1) : null;
    });

  const resetLamps = (): Promise<void> =>
    mutateLamps(() => {
      const fresh = JSON.parse(originalLamps) as LampPost[];
      LAMPS.length = 0;
      for (const l of fresh) LAMPS.push(l);
      lampIndex = null;
    });

  const copyLamps = (): void => {
    const text = lampsSpecText();
    out.textContent = text;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {
        out.textContent = text + '\n(clipboard blocked — copy manually)';
      });
    }
  };

  const move = (dx: number, dz: number): Promise<void> =>
    mutate(() => {
      if (!selected) return;
      if (mode.kind === 'whole') {
        const nx = selected.pos[0] + dx;
        const nz = selected.pos[1] + dz;
        if (Math.hypot(nx, nz) > 95) return; // stay inside the dome
        selected.pos[0] = R2(nx);
        selected.pos[1] = R2(nz);
        return;
      }
      for (const pm of targetPieces()) {
        const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
        pm.offset = [R2(ox + dx), R2(oy), R2(oz + dz)];
      }
    });

  const rotate = (d: number): Promise<void> =>
    mutate(() => {
      if (!selected) return;
      if (mode.kind === 'whole') {
        selected.rotationY = R2(selected.rotationY + d);
        return;
      }
      if (mode.kind === 'piece') {
        const pm = targetPieces()[0];
        if (pm) pm.rotationY = R2((pm.rotationY ?? 0) + d);
        return;
      }
      // Group: spin offsets about the patch centroid, turn each piece too.
      const members = targetPieces();
      const [cx, , cz] = groupCentroid(members);
      const cos = Math.cos(d);
      const sin = Math.sin(d);
      for (const pm of members) {
        const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
        const lx = ox - cx;
        const lz = oz - cz;
        pm.offset = [R2(cx + lx * cos + lz * sin), R2(oy), R2(cz - lx * sin + lz * cos)];
        pm.rotationY = R2((pm.rotationY ?? 0) + d);
      }
    });

  const rescale = (f: number): Promise<void> =>
    mutate(() => {
      if (!selected) return;
      for (const pm of targetPieces()) {
        pm.scale = R2(effScale(pm) * f);
      }
      seatRoofs(selected);
    });

  function modeSteps(): number {
    // whole + one step per field patch + one step per piece
    if (!selected) return 1;
    return 1 + groups.length + selected.models.length;
  }

  function stepToMode(step: number): SelMode {
    if (!selected) return { kind: 'whole' };
    if (step === 0) return { kind: 'whole' };
    if (step - 1 < groups.length) return { kind: 'group', index: step - 1 };
    return { kind: 'piece', index: step - 1 - groups.length };
  }

  function modeToStep(m: SelMode): number {
    if (!selected) return 0;
    if (m.kind === 'whole') return 0;
    if (m.kind === 'group') return 1 + m.index;
    return 1 + groups.length + m.index;
  }

  const cycleMode = (d: number): void => {
    if (!selected) return;
    const n = modeSteps();
    mode = stepToMode((modeToStep(mode) + d + n * 2) % n);
    refreshPanel();
    showRings();
  };

  const setMode = (m: SelMode): void => {
    mode = m;
    refreshPanel();
    showRings();
  };

  const resetBuilding = (): Promise<void> =>
    mutate(() => {
      if (!selected) return;
      const raw = originals.get(selected.id);
      if (!raw) return;
      const fresh = JSON.parse(raw) as Building;
      selected.pos = fresh.pos;
      selected.rotationY = fresh.rotationY;
      selected.models = fresh.models;
      mode = { kind: 'whole' };
      computeGroups(selected);
    });

  const copySpec = (): void => {
    if (!selected) return;
    const text = specText(selected);
    out.textContent = text;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {
        out.textContent = text + '\n(clipboard blocked — copy manually)';
      });
    }
  };

  function selectAt(clientX: number, clientY: number): void {
    if (!editOn || !api.isTopActive()) return;
    const g = api.groundAt(clientX, clientY);
    if (!g) return;
    lastTap = g;
    // Lamps first: nearest post within 4 m wins (they're thin at top height,
    // so they get priority over the building piece underneath).
    {
      let li = -1;
      let ld = 4;
      LAMPS.forEach((lamp, i) => {
        const d = Math.hypot(g[0] - lamp.pos[0], g[1] - lamp.pos[1]);
        if (d < ld) {
          ld = d;
          li = i;
        }
      });
      if (li >= 0) {
        selected = null;
        lampIndex = li;
        refreshPanel();
        showRings();
        return;
      }
    }
    lampIndex = null;
    // Tap = the piece under your finger: nearest piece across every
    // building within 5 m. Tapping the already-selected piece toggles back
    // out to the whole building; tapping empty ground picks the building.
    {
      let bb: Building | null = null;
      let bi = -1;
      let bd = 5;
      for (const b of BUILDINGS) {
        b.models.forEach((pm, i) => {
          const [wx, wz] = pieceWorld(b, pm);
          const d = Math.hypot(g[0] - wx, g[1] - wz);
          if (d < bd) {
            bd = d;
            bb = b;
            bi = i;
          }
        });
      }
      if (bb && bi >= 0) {
        if (
          selected === bb &&
          mode.kind === 'piece' &&
          mode.index === bi
        ) {
          mode = { kind: 'whole' };
        } else {
          selected = bb;
          computeGroups(bb);
          mode = { kind: 'piece', index: bi };
        }
        refreshPanel();
        showRings();
        return;
      }
    }
    let bestB: Building | null = null;
    let bestD = Infinity;
    for (const b of BUILDINGS) {
      const d =
        Math.hypot(g[0] - b.pos[0], g[1] - b.pos[1]) - (b.collision.r || 3);
      if (d < bestD) {
        bestD = d;
        bestB = b;
      }
    }
    selected = bestD < 6 ? bestB : null;
    mode = { kind: 'whole' };
    computeGroups(selected);
    refreshPanel();
    showRings();
  }

    editBtn.addEventListener('click', () => {
    editOn = !editOn;
    editBtn.style.opacity = editOn ? '1' : '0.55';
    editBtn.style.fontWeight = editOn ? '700' : '400';
    if (!editOn) {
      selected = null;
      lampIndex = null;
      lastTap = null;
    }
    mode = { kind: 'whole' };
    groups = [];
    refreshPanel();
    showRings();
  });

  // Tap = select (edit mode), drag = pan (always in top view). Pinch and
  // the joystick never reach here as single-canvas gestures.
  const pointers = new Map<number, { x: number; y: number }>();
  let panDown: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!api.isTopActive() || e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      panDown = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    } else {
      panDown = null; // second finger: pinch territory, not a pan
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !panDown || pointers.size !== 1) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const moved = Math.hypot(e.clientX - panDown.x, e.clientY - panDown.y);
    if (moved > 6) {
      api.panPixels(prev.x - e.clientX, prev.y - e.clientY);
      canvas.style.cursor = 'grabbing';
    }
  });
  const up = (e: PointerEvent): void => {
    const start = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!start) {
      panDown = null;
      return;
    }
    const wasTap =
      panDown !== null &&
      Math.hypot(e.clientX - panDown.x, e.clientY - panDown.y) <= 6 &&
      pointers.size === 0;
    panDown = null;
    canvas.style.cursor = api.isTopActive() ? 'grab' : '';
    if (wasTap) selectAt(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  return {
    // Re-run after every rebuild (the world clear drops the rings).
    resync(): void {
      if (selected) computeGroups(selected);
      if (lampIndex !== null && lampIndex >= LAMPS.length) {
        lampIndex = LAMPS.length > 0 ? LAMPS.length - 1 : null;
      }
      showRings();
      refreshPanel();
    },
  };
}
