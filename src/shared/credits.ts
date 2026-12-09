// Colony 7 credits (single source of truth): the README table and the
// in-game Licenses modal both render from here, so they can never drift.

export interface CreditRow {
  /** What it is, as players should read it. */
  asset: string;
  author: string;
  /** Licence display name. */
  licence: string;
  /** Licence page URL (opens in a new tab). Omit only if there is none. */
  href?: string;
  /** Unused; kept for type compatibility. */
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
        asset: 'Logo, icons, colonist and UI design',
        author: 'Satyam',
        licence: 'Original work',
      },
      {
        asset: 'Vela portrait: original art made for Colony 7',
        author: 'Satyam',
        licence: 'Original work',
      },
    ],
  },
  {
    id: 'models',
    title: '3D models',
    rows: [
      {
        asset: 'Space Base Bits',
        author: 'Kay Lousberg (KayKit)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Space Kit, Space Station Kit, Modular Space Kit, Nature Kit',
        author: 'Kenney (kenney.nl)',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Ultimate Space Kit (domes, rocks, solar panels, mech suits, Enemy Small)',
        author: 'Quaternius',
        licence: 'CC0',
        href: CC0,
      },
      {
        asset: 'Planet Mars 3D model',
        author: 'NASA/JPL-Caltech',
        licence: 'NASA media',
        href: 'https://science.nasa.gov/resource/planet-mars-3d-model/',
      },
    ],
  },
  {
    id: 'textures',
    title: 'Textures',
    rows: [
      {
        asset: 'Arid ground textures',
        author: 'pansapiens (OpenGameArt)',
        licence: 'CC0',
        href: CC0,
      },
    ],
  },
  {
    id: 'music',
    title: 'Music',
    rows: [
      {
        asset: 'Exploration Theme',
        author: 'Cleyton Kauffman',
        licence: 'CC0',
        href: CC0,
      },
    ],
  },
  {
    id: 'fonts',
    title: 'Fonts',
    rows: [
      {
        asset: 'Pingsan',
        author: 'Khurasan',
        licence: 'Free for personal and commercial use',
        href: 'https://www.fontspace.com/pingsan-font-f112393',
      },
      {
        asset: 'Fredoka, Nunito',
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
        licence: 'BSD-3-Clause',
      },
    ],
  },
  {
    id: 'reddit',
    title: 'Reddit content',
    rows: [
      {
        asset: 'Snoovatars',
        author: 'Their Reddit users',
        licence: 'Shown in game, not redistributed',
      },
    ],
  },
];
