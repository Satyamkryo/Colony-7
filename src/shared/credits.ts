// Colony 7 credits (single source of truth): the README table and the
// in-game Licenses modal both render from here, so they can never drift.
// "Source unverified" rows are shown as such in both places — never hidden.

export interface CreditRow {
  /** What it is (and the exact source filename where it matters). */
  asset: string;
  author: string;
  /** Licence display name. */
  licence: string;
  /** Licence page URL (opens in a new tab). Omit only if there is none. */
  href?: string;
  /** Provenance could not be established — needs Satyam to confirm/replace. */
  unverified?: boolean;
}

export interface CreditGroup {
  id: string;
  title: string;
  rows: CreditRow[];
}

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

export const CREDIT_GROUPS: CreditGroup[] = [
  {
    id: 'game',
    title: 'Game',
    rows: [
      {
        asset: 'Colony 7 logo, icons, default colonist, UI design',
        author: 'Colony 7 (original work)',
        licence: 'Original work',
      },
      {
        asset: 'COLONY 7 text wordmark (Pingsan letterforms, outlined)',
        author: 'Colony 7 (original work)',
        licence: 'Original work',
      },
    ],
  },
  {
    id: 'models',
    title: '3D models',
    rows: [
      {
        asset: 'Space Base Bits — habitats, cargo, storage, rover (public/models/kaykit/)',
        author: 'Kay Lousberg (KayKit)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Space Kit · Space Station Kit · Modular Space Kit · Nature Kit (public/models/space-kit/, space-station-kit/, nature-kit/)',
        author: 'Kenney (kenney.nl)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Ultimate Space Kit — domes, rocks, solar panels (public/models/quaternius/)',
        author: 'Quaternius',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Mars globe (public/models/mars/mars.glb, from 24881_Mars_1_6792.glb)',
        author: 'Source unverified',
        licence: 'Licence unverified — replace or confirm before reusing outside this project',
        unverified: true,
      },
    ],
  },
  {
    id: 'textures',
    title: 'Textures',
    rows: [
      {
        asset: '“Arid ground textures” red_earth_03 (public/textures/mars/)',
        author: 'pansapiens (OpenGameArt)',
        licence: 'CC0',
        href: CC0,
      },
    ],
  },
  {
    id: 'audio',
    title: 'Audio',
    rows: [
      {
        asset: 'Interface Sounds — tap (select_001), good (confirmation_001), bad (error_004), alarm (glitch_001)',
        author: 'Kenney (kenney.nl)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Sci-Fi Sounds — rocket launch (explosionCrunch_000)',
        author: 'Kenney (kenney.nl)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Ambient loop (public/audio/ambient.mp3, from outer_space.mp3)',
        author: 'Source unverified',
        licence: 'Licence unverified — replace or confirm before reusing outside this project',
        unverified: true,
      },
    ],
  },
  {
    id: 'fonts',
    title: 'Fonts',
    rows: [
      {
        asset: 'Pingsan — logo and big title moments (design-system/fonts/Pingsan/, public/Pingsan.ttf)',
        author: 'Khurasan',
        licence: 'Free for personal and commercial use',
        href: 'https://www.fontspace.com/pingsan-font-f112393',
      },
      {
        asset: 'Fredoka, Nunito — UI text (loaded at runtime from Google Fonts)',
        author: 'Google Fonts',
        licence: 'SIL Open Font License 1.1',
        href: 'https://openfontlicense.org',
      },
    ],
  },
  {
    id: 'code',
    title: 'Code & libraries',
    rows: [
      {
        asset: 'three.js',
        author: 'three.js authors',
        licence: 'MIT',
        href: 'https://github.com/mrdoob/three.js',
      },
      {
        asset: 'Devvit three.js starter template',
        author: 'Reddit Inc.',
        licence: 'BSD-3-Clause (see LICENSE)',
      },
    ],
  },
  {
    id: 'reddit',
    title: 'Reddit content',
    rows: [
      {
        asset: 'Snoovatars — player avatars, loaded at runtime',
        author: 'Belong to their Reddit users',
        licence: 'Shown with the player’s avatar; not redistributed',
      },
    ],
  },
];
