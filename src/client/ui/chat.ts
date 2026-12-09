// Colony 7 live chat client (permanent game code, Build Plan §10).
// Session-scoped: the panel shows only messages that arrive while it is
// open; there is no history endpoint. Own-avatar bubbles included (Step 1);
// remote-player bubbles arrive with Step 2 presence.
import * as THREE from 'three';
import { connectRealtime, disconnectRealtime } from '@devvit/web/client';
import type { Controls } from '../player/controls';
import { headTopWorldY, tagWorldH } from '../billboard';
import { loadSettings } from './settings';
import { icon, xBtnHtml, type IconName } from './icons';
import { PICKER_EMOJIS, QUICK_EMOTES, channelName, isEmojiOnly, stripUrls } from '../../shared/chat';
import type { ChatWireMessage, PresenceWireMessage, VelaWireMessage } from '../../shared/chat';
import { CHAT_MAX_GRAPHEMES } from '../../shared/tuning';

export interface ChatDeps {
  controls: Controls;
  getUsername: () => string;
  getSnoov: () => string | null;
  isLoggedIn: () => boolean;
  isMod: () => Promise<boolean>;
  onBubble?: (text: string, emojiOnly: boolean) => void;
  /** Live-player positions arrive on the same channel (Step 2 presence). */
  onPresence?: (m: PresenceWireMessage) => void;
  /** Remote players' floating bubbles (Step 2 avatars share the anchor). */
  onRemoteBubble?: (username: string, text: string, emojiOnly: boolean) => void;
}

export interface ChatHandle {
  update: (camera: THREE.Camera, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

type WireMsg =
  | ChatWireMessage
  | VelaWireMessage
  | { kind: 'mod'; action: 'delete' | 'clear'; id?: string }
  | { kind: string };

const MAX_PANEL = 30;
const BUBBLE_MS = 4000;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function iconBtn(name: IconName, label: string, size = 28): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'c7 c7-hud__btn c7-corner-btn';
  b.innerHTML = icon(name, size);
  b.setAttribute('aria-label', label);
  return b;
}

export function setupChat(deps: ChatDeps): ChatHandle {
  const chatOn = (): boolean => loadSettings().chat;

  // HUD button with unread badge (right-edge stack, below Licenses).
  const btn = iconBtn('comments', 'Chat');
  const badge = document.createElement('span');
  badge.className = 'c7-chat__badge';
  badge.style.display = 'none';
  badge.textContent = '0';
  btn.appendChild(badge);
  document.body.appendChild(btn);

  // Bottom sheet.
  const sheet = document.createElement('div');
  sheet.className = 'c7 c7-panel c7-chat';
  sheet.style.display = 'none';
  sheet.innerHTML =
    `<div class="c7-chat__head">` +
    `<h2 class="c7-panel__title">Colony chat</h2>` +
    `<span class="c7-chat__conn" data-conn></span>` +
    `${xBtnHtml('Close chat', 'data-close')}` +
    `</div>` +
    `<div class="c7-chat__list c7-scroll c7-scroll--cream" data-list></div>` +
    `<div class="c7-chat__quick c7-scroll c7-scroll--cream" data-quick></div>` +
    `<div class="c7-chat__picker c7-scroll c7-scroll--cream" data-picker style="display:none"></div>` +
    `<div class="c7-chat__note" data-note style="display:none"></div>` +
    `<form class="c7-chat__form" data-form>` +
    `<button type="button" class="c7 c7-hud__btn" data-emoji aria-label="Emoji picker"></button>` +
    `<input class="c7-chat__input" data-input type="text" maxlength="240" ` +
    `placeholder="Say something…" autocomplete="off" enterkeyhint="send" />` +
    `<button type="submit" class="c7 c7-btn" data-send>Send</button>` +
    `</form>`;
  document.body.appendChild(sheet);

  const list = sheet.querySelector('[data-list]') as HTMLElement;
  const quick = sheet.querySelector('[data-quick]') as HTMLElement;
  const picker = sheet.querySelector('[data-picker]') as HTMLElement;
  const note = sheet.querySelector('[data-note]') as HTMLElement;
  const form = sheet.querySelector('[data-form]') as HTMLFormElement;
  const input = sheet.querySelector('[data-input]') as HTMLInputElement;
  const connEl = sheet.querySelector('[data-conn]') as HTMLElement;
  const emojiBtn = sheet.querySelector('[data-emoji]') as HTMLButtonElement;
  emojiBtn.innerHTML = icon('emote', 28);

  // Action menu (long-press / right-click): Report, plus Delete/Mute for mods.
  const menu = document.createElement('div');
  menu.className = 'c7 c7-panel c7-chat__menu';
  menu.style.display = 'none';
  document.body.appendChild(menu);

  // Own-avatar bubble (Step 1; remote bubbles come with presence).
  const bubble = document.createElement('div');
  bubble.className = 'c7 c7-chat__bubble';
  bubble.style.display = 'none';
  document.body.appendChild(bubble);
  let bubbleUntil = 0;
  let bubbleTimer: number | null = null;

  const seen = new Set<string>();
  let unread = 0;
  let open = false;
  let connected = false;
  let retryTimer: number | null = null;
  let controlsHeld = false;
  let controlsPrev = true;

  const refreshBtn = (): void => {
    btn.style.display = chatOn() ? '' : 'none';
    if (!chatOn() && open) closePanel();
  };
  window.addEventListener('c7-chat-opt', refreshBtn);
  refreshBtn();

  const setConn = (): void => {
    connEl.textContent = connected ? '' : 'reconnecting…';
    connEl.style.display = connected ? 'none' : '';
  };
  setConn();

  function showNote(text: string): void {
    note.textContent = text;
    note.style.display = '';
    window.setTimeout(() => {
      if (note.textContent === text) note.style.display = 'none';
    }, 4000);
  }

  function showBubble(text: string, emojiOnly: boolean): void {
    bubble.textContent = text;
    bubble.classList.toggle('is-emoji', emojiOnly);
    bubble.style.display = '';
    bubbleUntil = Date.now() + BUBBLE_MS;
    if (bubbleTimer) window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => {
      bubble.style.display = 'none';
    }, BUBBLE_MS);
    deps.onBubble?.(text, emojiOnly);
  }

  function addMessage(m: ChatWireMessage): void {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    const div = document.createElement('div');
    div.className = 'c7-chat__msg' + (m.emojiOnly ? ' is-emoji' : '');
    div.dataset.id = m.id;
    div.dataset.from = m.from;
    const from = document.createElement('span');
    from.className = 'c7-chat__from';
    from.textContent = m.from === deps.getUsername() ? 'you' : m.from;
    const text = document.createElement('span');
    text.className = 'c7-chat__text';
    text.textContent = m.text;
    div.append(from, text);
    list.appendChild(div);
    while (list.children.length > MAX_PANEL && list.firstChild) {
      list.firstChild.remove();
    }
    list.scrollTop = list.scrollHeight;
    if (!open) {
      unread++;
      badge.textContent = String(unread);
      badge.style.display = '';
    }
    if (m.from === deps.getUsername()) showBubble(m.text, m.emojiOnly);
    else deps.onRemoteBubble?.(m.from, m.text, m.emojiOnly);
  }

  function addVela(m: VelaWireMessage): void {
    const key = `vela:${m.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    const div = document.createElement('div');
    div.className = 'c7-chat__msg is-vela';
    div.dataset.id = m.id;
    const pic = document.createElement('img');
    pic.className = 'c7-chat__vela-pic';
    pic.src = '/characters/vela-neutral-128.png';
    pic.alt = 'Vela';
    pic.style.cssText =
      'width:28px;height:28px;border-radius:50%;object-fit:cover;flex:none;' +
      'border:2px solid var(--ink-900);';
    const from = document.createElement('span');
    from.className = 'c7-chat__from';
    from.textContent = 'Vela';
    const text = document.createElement('span');
    text.className = 'c7-chat__text';
    text.textContent = m.text;
    div.append(pic, from, text);
    list.appendChild(div);
    while (list.children.length > MAX_PANEL && list.firstChild) {
      list.firstChild.remove();
    }
    list.scrollTop = list.scrollHeight;
    if (!open) {
      unread++;
      badge.textContent = String(unread);
      badge.style.display = '';
    }
  }

  function applyMod(action: 'delete' | 'clear', id?: string): void {
    if (action === 'clear') {
      list.innerHTML = '';
      return;
    }
    if (!id) return;
    const el = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
    el?.remove();
  }

  function onWire(raw: WireMsg): void {
    if (!raw || typeof raw.kind !== 'string') return;
    if (raw.kind === 'chat') addMessage(raw as ChatWireMessage);
    else if (raw.kind === 'vela') addVela(raw as VelaWireMessage);
    else if (raw.kind === 'presence') deps.onPresence?.(raw as PresenceWireMessage);
    else if (raw.kind === 'mod') {
      const m = raw as { action: 'delete' | 'clear'; id?: string };
      if (m.action === 'delete' || m.action === 'clear') applyMod(m.action, m.id);
    }
    // presence / leave arrive with Step 2.
  }

  function connect(): void {
    if (!chatOn()) return;
    try {
      connectRealtime<{ kind: string }>({
        channel: channelName(),
        onConnect: () => {
          connected = true;
          setConn();
        },
        onDisconnect: () => {
          connected = false;
          setConn();
          // Retry: the socket may come back (app backgrounded, network blip).
          if (retryTimer) window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(() => {
            try {
              disconnectRealtime(channelName());
            } catch {
              // Already gone.
            }
            connect();
          }, 3000);
        },
        onMessage: (raw) => onWire(raw as WireMsg),
      });
    } catch (err) {
      // Not inside a Devvit post (local screenshots): reconnecting state.
      console.error('c7:chat connect failed', err);
      connected = false;
      setConn();
    }
  }
  connect();

  function openPanel(): void {
    if (!document.body.classList.contains('playing')) return;
    open = true;
    unread = 0;
    badge.style.display = 'none';
    sheet.style.display = '';
    syncReadOnly();
    stickAboveKeyboard();
    if (deps.isLoggedIn()) input.focus({ preventScroll: true });
    else {
      // Persistent (no auto-hide): the panel is read-only for guests.
      note.textContent = 'Log in to chat.';
      note.style.display = '';
    }
  }

  function closePanel(): void {
    open = false;
    sheet.style.display = 'none';
    menu.style.display = 'none';
    picker.style.display = 'none';
    releaseControls();
  }

  btn.addEventListener('click', () => {
    if (sheet.style.display === 'none') openPanel();
    else closePanel();
  });
  sheet.querySelector('[data-close]')?.addEventListener('click', closePanel);
  // Desktop Esc closes the open panel (typing in the input never reaches
  // here — the input holds its own focus and Esc blurs first).
  const onChatKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && open) closePanel();
  };
  window.addEventListener('keydown', onChatKey);
  // Tapping outside the sheet (not the toggle, not the report menu)
  // closes it too.
  const onDocTap = (e: MouseEvent): void => {
    if (!open) return;
    const t = e.target as Node | null;
    if (!t || sheet.contains(t) || btn.contains(t) || menu.contains(t)) return;
    closePanel();
  };
  document.addEventListener('click', onDocTap);

  // Quick emotes: one tap sends immediately.
  for (const e of QUICK_EMOTES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'c7-chat__emote';
    b.textContent = e;
    b.setAttribute('aria-label', `Send ${e}`);
    b.addEventListener('click', () => void send(e));
    quick.appendChild(b);
  }

  // Picker: tap inserts at the cursor.
  for (const e of PICKER_EMOJIS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'c7-chat__emote';
    b.textContent = e;
    b.addEventListener('click', () => {
      const s = input.selectionStart ?? input.value.length;
      const epos = input.selectionEnd ?? input.value.length;
      input.value = input.value.slice(0, s) + e + input.value.slice(epos);
      input.focus({ preventScroll: true });
    });
    picker.appendChild(b);
  }
  emojiBtn.addEventListener('click', () => {
    picker.style.display = picker.style.display === 'none' ? '' : 'none';
  });

  // Input focus rule: typing must never move the player or fire GO.
  // controls.enabled=false zeroes the move vector; the prompts key handler
  // ignores events from inputs. Joystick is untouched by typing.
  const holdControls = (): void => {
    if (controlsHeld) return;
    controlsHeld = true;
    controlsPrev = deps.controls.enabled;
    deps.controls.enabled = false;
  };
  function releaseControls(): void {
    if (!controlsHeld) return;
    controlsHeld = false;
    deps.controls.enabled = controlsPrev;
  }
  input.addEventListener('focus', holdControls);
  input.addEventListener('blur', releaseControls);

  async function send(text: string): Promise<void> {
    // Same transform the server applies, so the instant bubble matches
    // the accepted message exactly.
    const capped = (() => {
      const noLinks = stripUrls(text.trim());
      const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
      return [...seg.segment(noLinks)]
        .slice(0, CHAT_MAX_GRAPHEMES)
        .map((s) => s.segment)
        .join('');
    })();
    if (!capped) return;
    if (!deps.isLoggedIn()) {
      showNote('Log in to chat.');
      return;
    }
    try {
      const res = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: capped, snoov: deps.getSnoov() }),
      });
      if (res.ok) {
        if (input.value.trim() === capped || stripUrls(input.value.trim()) === capped) input.value = '';
        // Own bubble shows at once; the realtime echo only fills the panel.
        showBubble(capped, isEmojiOnly(capped));
        return;
      }
      if (res.status === 429) {
        const body = (await res.json().catch(() => null)) as {
          retryInMs?: number;
        } | null;
        const s = Math.ceil((body?.retryInMs ?? 3000) / 1000);
        showNote(`Slow down. Try again in ${s}s.`);
        return;
      }
      if (res.status === 400) {
        const body = (await res.json().catch(() => null)) as {
          reason?: string;
          message?: string;
        } | null;
        showNote(body?.reason === 'filtered' ? 'Blocked by the colony filter.' : (body?.message ?? 'Message rejected.'));
        return;
      }
      if (res.status === 403) {
        showNote('You are muted.');
        return;
      }
      showNote('Chat failed. Reconnecting…');
    } catch {
      showNote('Chat failed. Reconnecting…');
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void send(input.value);
  });

  // Long-press (touch) / right-click (desktop) → Report (+ Delete/Mute).
  let pressTimer: number | null = null;
  const openMenuFor = (msgEl: HTMLElement, x: number, y: number): void => {
    // Guests have no report/delete actions.
    if (!deps.isLoggedIn()) return;
    const id = msgEl.dataset.id;
    const from = msgEl.dataset.from;
    if (!id) return;
    void (async () => {
      const mod = await deps.isMod().catch(() => false);
      menu.innerHTML = '';
      const mkBtn = (label: string, fn: () => void): void => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'c7 c7-btn c7-btn--cream c7-chat__menu-btn';
        b.textContent = label;
        b.addEventListener('click', () => {
          menu.style.display = 'none';
          fn();
        });
        menu.appendChild(b);
      };
      if (from) {
        mkBtn('Report', () => {
          void fetch('/api/chat/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
          })
            .then(() => showNote('Reported. The mods will take a look.'))
            .catch(() => showNote('Report failed.'));
        });
        if (mod) {
          mkBtn('Delete', () => {
            void fetch('/api/chat/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id }),
            }).catch(() => showNote('Delete failed.'));
          });
          mkBtn(`Mute ${from}`, () => {
            void fetch('/api/chat/mute', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: from }),
            }).catch(() => showNote('Mute failed.'));
          });
        }
      } else {
        // Vela: can't be reported or deleted.
        showNote('Vela answers to no one.');
        return;
      }
      menu.style.left = `${Math.min(x, window.innerWidth - 190)}px`;
      menu.style.top = `${Math.max(8, y - 140)}px`;
      menu.style.display = '';
    })();
  };
  list.addEventListener('contextmenu', (e) => {
    const msgEl = (e.target as HTMLElement).closest('.c7-chat__msg') as HTMLElement | null;
    if (!msgEl) return;
    e.preventDefault();
    openMenuFor(msgEl, e.clientX, e.clientY);
  });
  list.addEventListener('pointerdown', (e) => {
    const msgEl = (e.target as HTMLElement).closest('.c7-chat__msg') as HTMLElement | null;
    if (!msgEl || e.pointerType === 'mouse') return;
    if (pressTimer) window.clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => openMenuFor(msgEl, e.clientX, e.clientY), 500);
  });
  list.addEventListener('pointerup', () => {
    if (pressTimer) window.clearTimeout(pressTimer);
  });
  list.addEventListener('pointercancel', () => {
    if (pressTimer) window.clearTimeout(pressTimer);
  });
  document.addEventListener('click', (e) => {
    if (menu.style.display !== 'none' && !menu.contains(e.target as Node)) {
      menu.style.display = 'none';
    }
  });

  // Logged out = read-only: no input, emotes or picker, just the feed
  // plus the login note. Guests can read but never send (the server 401s).
  function syncReadOnly(): void {
    const ro = !deps.isLoggedIn();
    form.style.display = ro ? 'none' : '';
    quick.style.display = ro ? 'none' : '';
    if (ro) picker.style.display = 'none';
  }
  syncReadOnly();

  // Phone keyboard: keep the sheet above it via the visual viewport.
  function stickAboveKeyboard(): void {
    const vv = window.visualViewport;
    if (!vv || sheet.style.display === 'none') {
      sheet.style.bottom = '';
      return;
    }
    const gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    sheet.style.bottom = gap > 0 ? `${Math.round(gap)}px` : '';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', stickAboveKeyboard);
    window.visualViewport.addEventListener('scroll', stickAboveKeyboard);
  }

  if (!deps.isLoggedIn()) {
    showNote('Log in to chat.');
  }

  return {
    // Own bubble stacks over the name tag: head top + tag height projected
    // every frame, bubble bottom (pointer tip) 6 px above the tag top —
    // above the head at every zoom, walking or standing.
    update: (camera, playerPos) => {
      if (bubble.style.display === 'none' || Date.now() > bubbleUntil) {
        if (bubble.style.display !== 'none' && Date.now() > bubbleUntil) {
          bubble.style.display = 'none';
        }
        return;
      }
      const dist = camera.position.distanceTo(playerPos);
      const headY = playerPos.y + headTopWorldY();
      _v.set(playerPos.x, headY, playerPos.z).project(camera);
      if (_v.z > 1) {
        bubble.style.display = 'none';
        return;
      }
      // Tag height in screen px: project a second point one tag above
      // the head and take the pixel gap — exact at every zoom level.
      _v2.set(playerPos.x, headY + tagWorldH(dist), playerPos.z).project(camera);
      const hx = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const hy = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      const tagHpx = Math.max(
        8,
        Math.abs((-_v2.y * 0.5 + 0.5) * window.innerHeight - hy)
      );
      const bw = bubble.offsetWidth || 180;
      const x = Math.min(
        Math.max(hx, bw / 2 + 8),
        window.innerWidth - bw / 2 - 8
      );
      const y = Math.min(Math.max(hy - tagHpx - 6, 8), window.innerHeight - 8);
      bubble.style.left = `${x.toFixed(0)}px`;
      bubble.style.top = `${y.toFixed(0)}px`;
    },
    dispose: () => {
      if (retryTimer) window.clearTimeout(retryTimer);
      if (bubbleTimer) window.clearTimeout(bubbleTimer);
      window.removeEventListener('c7-chat-opt', refreshBtn);
      window.removeEventListener('keydown', onChatKey);
      document.removeEventListener('click', onDocTap);
      try {
        disconnectRealtime(channelName());
      } catch {
        // Already gone.
      }
      btn.remove();
      sheet.remove();
      menu.remove();
      bubble.remove();
    },
  };
}
