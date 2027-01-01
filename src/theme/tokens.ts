/**
 * Design tokens — the single source of truth for how Evlore looks.
 * Values come from the "Gen Z Event Management Design" in Claude Design.
 *
 * Rules:
 * - Components read `colors`, never `palette` directly.
 * - Screens read `spacing` / `layout` for gaps only; everything visual goes
 *   through a component.
 * - Light mode only for MVP.
 */

/* ── Raw palette (from the design's OKLCH ramps) ── */
export const palette = {
  sand: '#f5ead8',
  sandDeep: '#ebddc5',
  ink: '#201e1d',
  white: '#ffffff',

  neutral100: '#f9f4ed',
  neutral200: '#eee7db',
  neutral300: '#dcd3c4',
  neutral400: '#c0b6a5',
  neutral500: '#a19786',
  neutral600: '#82796a',
  neutral700: '#645c50',
  neutral800: '#474238',
  neutral900: '#2e2b25',

  clay: '#c67139',
  clay100: '#fff2eb',
  clay200: '#ffe1d0',
  clay300: '#ffc6a5',
  clay400: '#f6a06b',
  clay500: '#d67f48',
  clay600: '#b2622d',
  clay700: '#8c491a',
  clay800: '#643312',
  clay900: '#402310',

  sage: '#7a8a5e',
  sage100: '#f0fae1',
  sage200: '#e1eecc',
  sage300: '#ccdbb2',
  sage400: '#aebf92',
  sage500: '#8fa073',
  sage600: '#728157',
  sage700: '#56633f',
  sage800: '#3d472b',
  sage900: '#272e1b',

  // Design red, converted from oklch(0.44/0.62/0.95 … 28).
  red100: '#ffe7e3',
  red400: '#cd6055',
  red700: '#902822',
  // Not in the design — bright red for unseen-count badges (notification convention).
  alertRed: '#e0443a',
  // The red of the app icon's E (assets/images/evlore-mark.png).
  brandRed: '#ad0f12',

  // ── Evlore mood board (2026-12-31, Isaac's mockup): red, cream, yellow, orange ──
  red: '#ca3537',
  redSoft: '#fde4e1',
  redMuted: '#f0a19b',
  redLight: '#e0635f',
  redDeep: '#b02b2e',
  redPressed: '#932326',
  redDarkest: '#7a1c1f',
  /** Delete / leave / remove: a heavier red so it never reads as Continue. */
  maroon: '#8e1f22',
  maroonPressed: '#6e1619',
  maroonSoft: '#f5d9d6',
  maroonBorder: '#b5474a',
  cream: '#f7feee',
  creamRaised: '#fbfff6',
  creamSunken: '#efedd6',
  /** A warm cream, without `cream`'s hint of green. */
  creamWarm: '#fff7e6',
  yellow: '#fcde96',
  yellowTop: '#fddf99',
  /** A lighter yellow than the page: event cards' fill. */
  yellowSoft: '#fde9b5',
  peach: '#f6b48b',
  orange: '#fb845a',
} as const;

/* ── Semantic colours: name = job, not hue ── */
export const colors = {
  background: palette.yellow,
  /** Page background fade, top to bottom (Screen). */
  backgroundGradient: [palette.peach, palette.yellowTop] as const,
  /** Cards, chips, strips and bars on the page: see-through, so the page fade shows (2026-12-31). */
  group: 'transparent',
  /** Nothing: see-through (e.g. faces straight on a photo). */
  clear: 'transparent',
  /** Bottom colour of the page fade: the tab bar (outside Screen) uses it to match the page. */
  pageBottom: palette.yellowTop,
  /** Panels floating on the Planner map (date bar, date list, events of the day). */
  mapPanel: palette.yellowSoft, // same yellow as the event cards
  surface: palette.cream,
  /** Text boxes on the event form (InputToneContext). */
  fieldWarm: palette.creamWarm,
  /** Event cards and tiles: solid, close to the page yellow (their shadow marks the edge). */
  cardFill: palette.yellowSoft,
  surfaceSunken: palette.creamSunken,
  /** Loading placeholders (skeleton shapes). */
  skeleton: 'rgba(247, 254, 238, 0.55)',
  surfaceRaised: palette.creamRaised,

  text: palette.ink,
  textStrong: palette.neutral800,
  textMuted: palette.neutral700,
  textSubtle: palette.neutral600,
  textOnAccent: palette.cream,
  textOnOverlay: palette.white,

  border: 'rgba(32, 30, 29, 0.16)',
  borderFocus: palette.redLight,

  accent: palette.red,
  accentPressed: palette.redPressed,
  accentSoft: palette.redSoft,
  accentSoftBorder: palette.redDeep,
  accentText: palette.redDeep,
  accentStrongText: palette.redDarkest,
  accentMuted: palette.redMuted,

  secondary: palette.sage,
  secondarySoft: palette.sage100,
  secondaryMuted: palette.sage300,
  secondaryText: palette.sage800,

  neutralSoft: palette.neutral100,
  neutralMuted: palette.neutral300,
  track: palette.neutral300,
  toggleOff: palette.neutral400,

  success: palette.sage800,
  danger: palette.maroon,
  dangerPressed: palette.maroonPressed,
  dangerBorder: palette.maroonBorder,
  dangerSoft: palette.maroonSoft,
  alertBadge: palette.alertRed,
  brand: palette.brandRed,

  markerBorder: palette.neutral500,
  dashedBorder: palette.redLight,

  overlay: 'rgba(32, 30, 29, 0.72)',
  scrim: 'rgba(46, 43, 37, 0.5)',
  /** Planner map: the date bar / date list floating over the map (yellow, slightly see-through). */
  backgroundFrosted: 'rgba(252, 222, 150, 0.94)',
  /** Full-screen photo viewer background. */
  viewer: 'rgb(18, 17, 16)',
  pressedTint: 'rgba(32, 30, 29, 0.14)',
  pressedAccentTint: 'rgba(202, 53, 55, 0.18)',
} as const;

/* ── Spacing (rounded from the phone mockups) ── */
export const spacing = {
  xxs: 3,
  xs: 5,
  sm: 9,
  md: 13,
  lg: 18,
  xl: 22,
  xxl: 28,
  xxxl: 36,
} as const;

export const layout = {
  screenGutter: spacing.xl,
  touchTarget: 44,
  /** Widest a page's content gets (iPad, tablets); it sits centred beyond that. */
  contentMaxWidth: 680,
  /** Widest a dialog gets. */
  dialogMaxWidth: 480,
} as const;

/* ── Radii ── */
export const radii = {
  /** Planner calendar chips / day cells. */
  chip: 5,
  cell: 10,
  sm: 8,
  thumb: 14,
  md: 16,
  lg: 28,
  pill: 999,
} as const;

/* ── Sizes for fixed-dimension pieces ── */
export const sizes = {
  iconButton: 40,
  iconButtonSmall: 34,
  iconButtonTiny: 26,
  choiceMarker: 17,
  questionPhoto: 96,
  /** PayNow QR code in the event form and on the event page. */
  paymentQr: 200,
  /** Loading placeholder for a profile stat ("12 events attended"). */
  skeletonStat: 60,
  icon: 19,
  iconSmall: 16,
  iconLarge: 28,
  thumb: 56,
  /** Plain list rows: the picture on the left (notifications / events). */
  listThumb: { md: 64, lg: 96 },
  textAreaMinHeight: 90,
  toggle: { width: 38, height: 22, inset: 2 },
  coverImage: 250,
  /**
   * Every event cover is square — cropped to 1:1 on upload (iOS and Android) and
   * shown in a square box everywhere (cards, invites, event page, form, web page).
   */
  coverRatio: [1, 1] as [number, number],
  /** Edit memory popup: the photo grid scrolls past this height. */
  memoryGridHeight: 320,
  /** Planner: smallest height of a day in the month grid, and the colour bar on list rows. */
  calendarCell: 52,
  calendarChipPadding: 2,
  /** Event form: the small map under "Where". */
  mapPreview: 180,
  /** Planner map: space kept around pins, and the most the date list / day's events take up. */
  mapEdgePadding: 60,
  /** Numbered map pins, and the matching number badge on the event row. */
  mapPin: 26,
  /** Planner map legend: the colour dots. */
  legendDot: 8,
  mapDatePicker: 280,
  statusBar: 4,
  /** Photo carousel page dots (Archive posts). */
  carouselDot: 6,
  dialogListMax: 238,
  guestListMax: 430,
  paxInput: 84,
  tabBarCreate: 42,
  progressBar: 4,
  badgeDot: 8,
  /** Home wordmark: the icon's E, as tall as the Bebas capitals after it (0.7 × font size). */
  wordmarkMarkHeight: 28,
  wordmarkMarkWidth: 21,
  avatar: { inline: 16, xxs: 22, xs: 30, sm: 32, smd: 40, md: 48, lg: 60, xl: 96, xxl: 132 },
  eventCard: { width: 220, imageHeight: 172 },
  /** ScrollPanel 'half' height: this share of the screen height. */
  scrollPanelScreenShare: 0.5,
  /**
   * Heights used by ScrollPanel 'fill' to fill the screen below a Tabs row:
   * the bottom tab bar (without the home-indicator inset) and the Tabs row itself.
   */
  tabBarContentHeight: 56,
  tabsRowHeight: 40,
  /** Home: thin "back to Your events" strip shown at the top of slide 2. */
  peekStrip: 36,
  /** Skeleton text lines: body / title. */
  skeletonLine: 12,
  skeletonTitle: 20,
  /** Skeleton stand-in for an input field. */
  skeletonField: 48,
  /** Responses summary: height of an option's count bar. */
  tallyBar: 6,
  /** Event page: one face + first name in the participants grid. */
  participantTile: 64,
  /** Red unseen-count bubble on tabs. */
  countBadge: 18,
  /** Home slide 1 shrinks carousel cards to fit one screen, but never below this. */
  eventCardMinWidth: 150,
  /** Home grows its cards up to this to fill the first screen (both rows still fit). */
  homeEventCardMax: 320,
  /** Pull this far past the top of a list (iOS) to jump back to the previous slide. */
  pullBackDistance: 60,
  /** Always-visible scroll bar beside a ScrollPanel: track width, shortest handle. */
  scrollTrack: 4,
  scrollThumbMin: 24,
} as const;

/** Home's fanned card deck (EventCarousel overlap). */
export const carousel = {
  /** How far each card sits from the one before, as a share of the card width. */
  deckStep: 0.34,
  /** Size of the cards behind the front one. */
  deckBackScale: 0.88,
  /** You're going cards are this much wider than Your events' (both rows still fit one screen). */
  goingScale: 1.15,
} as const;

export const borders = {
  hairline: 1,
  marker: 1.5,
  thick: 2,
} as const;

export const opacity = {
  disabled: 0.45,
  /** Drafts on Home: greyed out so they read as not-yet-live. */
  dimmed: 0.5,
  /** Floating buttons while pressed. */
  pressed: 0.8,
  /** Skeleton pulse: faintest point of the fade. */
  skeletonLow: 0.45,
} as const;

/* ── Motion (ms) ── */
export const motion = {
  /** Loading placeholders only appear if loading takes longer than this (no flash). */
  skeletonDelay: 200,
  skeletonFadeIn: 150,
  /** One half of the skeleton pulse (fade out, then back in). */
  skeletonPulse: 800,
} as const;

/* ── Shadows (RN boxShadow strings) ── */
export const shadows = {
  sm: '0px 1px 2px rgba(46, 43, 37, 0.14)',
  md: '0px 3px 10px rgba(46, 43, 37, 0.16)',
  lg: '0px 12px 32px rgba(46, 43, 37, 0.22)',
  /** Event cards and tiles: strong enough that each card's edge reads against the page,
   *  also where its see-through bottom strip meets it. */
  card: '0px 4px 12px rgba(46, 43, 37, 0.32)',
} as const;

/* ── Typography ── */
export const fonts = {
  /** Inter Tight (Google Fonts, SIL Open Font License: free for the app and the website).
   *  Headings Bold, big titles Extra Bold (2027-01-01; Butler before). */
  heading: 'InterTight_700Bold',
  title: 'InterTight_800ExtraBold',
  body: 'Figtree_400Regular',
  bodySemiBold: 'Figtree_600SemiBold',
  bodyBold: 'Figtree_700Bold',
} as const;

/**
 * Text presets. Screens pick one of these by name through <Text variant="…" />;
 * restyling a preset here updates every screen that uses it.
 */
export const typography = {
  display: { fontFamily: fonts.title, fontSize: 36, lineHeight: 40 },
  title: { fontFamily: fonts.title, fontSize: 29, lineHeight: 33 },
  heading: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 24 },
  cardTitle: { fontFamily: fonts.heading, fontSize: 15.5, lineHeight: 17 },
  dialogTitle: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 24 },

  body: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 18 },
  bodyStrong: { fontFamily: fonts.bodyBold, fontSize: 13.5, lineHeight: 18 },
  input: { fontFamily: fonts.bodySemiBold, fontSize: 14 },
  inputSmall: { fontFamily: fonts.bodySemiBold, fontSize: 13 },
  button: { fontFamily: fonts.bodyBold, fontSize: 14 },
  buttonSmall: { fontFamily: fonts.bodyBold, fontSize: 11.5 },
  buttonTiny: { fontFamily: fonts.bodyBold, fontSize: 10.5 },
  tab: { fontFamily: fonts.bodyBold, fontSize: 12.5 },
  tabLarge: { fontFamily: fonts.bodyBold, fontSize: 16 },
  badgeCount: { fontFamily: fonts.bodyBold, fontSize: 11 },
  label: { fontFamily: fonts.bodyBold, fontSize: 14 },
  /** Plain list rows (Your events, Notifications): bigger than cards' text. */
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 17, lineHeight: 21 },
  rowText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20 },
  rowTextStrong: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20 },
  /** Planner: list row titles, calendar day numbers (today in bold) and the chips under them. */
  listTitle: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 18 },
  calendarDay: { fontFamily: fonts.body, fontSize: 11 },
  calendarToday: { fontFamily: fonts.bodyBold, fontSize: 11 },
  calendarChip: { fontFamily: fonts.bodyBold, fontSize: 8.5 },
  statusTag: { fontFamily: fonts.bodyBold, fontSize: 8.5, letterSpacing: 0.7, textTransform: 'uppercase' },
  small: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16 },
  /** Small, bold: e.g. the RSVP-by strip on invite cards. */
  smallBold: { fontFamily: fonts.bodyBold, fontSize: 11.5, lineHeight: 16 },
  caption: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15 },
  meta: { fontFamily: fonts.body, fontSize: 10.5, lineHeight: 14 },
  badge: { fontFamily: fonts.bodyBold, fontSize: 10 },
  tabLabel: { fontFamily: fonts.bodyBold, fontSize: 9.5 },
  /** Home wordmark letters after the E (the trial font's capitals). */
  wordmark: { fontFamily: fonts.title, fontSize: 40, lineHeight: 44 },
  eyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 9.5,
    letterSpacing: 0.95,
    textTransform: 'uppercase',
  },
} as const;

export type TypographyVariant = keyof typeof typography;
