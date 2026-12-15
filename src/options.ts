// Photo Mode's menu: its tabs, their options, their values and how each is shown.

export type OptionKind = "slider" | "choice";

export interface Option {
  readonly id: string;
  readonly label: string;
  readonly help: string;
  readonly kind: OptionKind;
  /** The values it steps through (a choice's are indices of `choices`). */
  readonly steps: readonly number[];
  /** The default value (one of `steps`). */
  readonly def: number;
  readonly choices?: readonly string[];
  /** How a value reads. */
  readonly show: (v: number) => string;
  /** Only shown while this says so. */
  readonly when?: (v: Values) => boolean;
}

export interface Tab {
  readonly id: string;
  readonly title: string;
  readonly options: readonly Option[];
}

export type Values = Record<string, number>;

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to + step / 2; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

function choice(id: string, label: string, help: string, choices: readonly string[], def = 0,
  when?: (v: Values) => boolean): Option {
  return { id, label, help, kind: "choice", steps: choices.map((_, i) => i), def, choices,
    show: (v) => choices[v] ?? "", when };
}

function slider(id: string, label: string, help: string, steps: readonly number[], def: number,
  show: (v: number) => string, when?: (v: Values) => boolean): Option {
  return { id, label, help, kind: "slider", steps, def, show, when };
}

const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const percent = (v: number) => `${Math.round(v)}%`;

export const FOCAL_LENGTHS = [12, 14, 16, 18, 21, 24, 28, 32, 35, 40, 45, 50, 60, 70, 85, 100, 120, 135, 160, 200, 250, 300];
export const APERTURES = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
const FOCUS = [0.3, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];

export const FILTERS = ["None", "Portrait 400", "Chrome 64", "Velvet 50", "Reportage", "Tungsten 800", "Gold 200",
  "Superia 400", "Ektar 100", "Bleach Bypass", "Teal & Orange", "Three-Strip", "Tri-X 400", "Pan 50", "Instant",
  "Satie", "Infrared", "Pocket Camera", "Console 64", "Aged Print", "Watercolour"];

/** Each film look's line of help. */
export const FILTER_HELP = [
  "No film look: the game's own colour.",
  "The portrait photographer's colour negative: soft contrast, creamy skin and gentle greens.",
  "The legendary colour slide: dense shadows, deep warm reds and saturated blues.",
  "The landscape slide: vivid greens and skies with rich contrast.",
  "Muted documentary colour with hard shadows and soft highlights.",
  "The night cinema stock: cool light, teal shadows and a red glow round bright lights.",
  "The warm consumer film of summer snapshots.",
  "Punchy everyday film with green-leaning shadows and clean highlights.",
  "The most saturated colour negative: crisp, vibrant and fine.",
  "Silver left in the print: low colour, harsh contrast and a metallic sheen.",
  "The blockbuster grade: teal shadows and warm light, skin kept natural.",
  "The dye-transfer colour of classic Hollywood: rich, separated primaries.",
  "The photojournalist's black and white: deep blacks, bright whites and grit.",
  "Smooth fine-grain black and white with a red filter's dark skies.",
  "The instant print: soft, faded blacks, warm highlights and cyan shadows.",
  "Paris around 1900, as Erik Satie was photographed: a red-blind glass plate, a soft uncoated portrait lens that glows round the lights, and a gelatin silver print's grain.",
  "False-colour infrared slide: leaves turn red and magenta, skies deep blue, skin pale gold.",
  "The handheld camera of 1998: 128 x 112 pixels, four shades of olive by dither, on its own reflective screen.",
  "The cartridge console of 1996 on a living-room TV: 320 x 240, 16-bit colour, a composite cable's soft colour and scanlines.",
  "A century-old print: faded brown silver, foxing spots, dust, scratches, a cracked fold and worn corners. Each visit wears it differently.",
  "A watercolour painting: flat transparent washes, pigment pooled at the edges and settled in the paper's grain, backruns and the pencil underneath.",
];

export const ASPECTS: readonly { name: string; w: number; h: number }[] = [
  { name: "Screen", w: 0, h: 0 }, { name: "16:9", w: 16, h: 9 }, { name: "21:9 Cinema", w: 21, h: 9 },
  { name: "32:9 Panorama", w: 32, h: 9 }, { name: "3:2 Film", w: 3, h: 2 }, { name: "4:3", w: 4, h: 3 },
  { name: "1:1 Square", w: 1, h: 1 }, { name: "4:5 Instagram", w: 4, h: 5 }, { name: "9:16 Stories", w: 9, h: 16 },
];

/** The aspect's width over height, 0 for the screen's. */
/** The picture inside each border, as effects/grade.glsl draws it: left, top, right and bottom, in shares of the photo's
 *  shorter side. */
export const BORDER_INSETS: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 0, 0], // None
  [0.026, 0.026, 0.026, 0.026], // Fine White
  [0.053, 0.053, 0.053, 0.053], // Gallery Black
  [0.045, 0.045, 0.045, 0.19], // Instant Film
  [0.04, 0.04, 0.04, 0.04], // Gold Line
  [0, 0.075, 0, 0.075], // Cinema Film
];

export function ratioOf(index: number): number {
  const a = ASPECTS[index];
  return a && a.h > 0 ? a.w / a.h : 0;
}

export const TABS: readonly Tab[] = [
  {
    id: "camera",
    title: "Camera",
    options: [
      slider("focal", "Focal Length", "Wide lenses (24 mm and below) suit landscapes; 50 to 85 mm suits portraits; 100 mm and up brings far details close.",
        FOCAL_LENGTHS, 24, (v) => `${v} mm`),
      slider("roll", "Tilt", "Tilts the horizon for a Dutch angle: a few degrees add energy to a shot.",
        range(-45, 45, 1), 0, (v) => `${signed(v)}°`),
      slider("speed", "Camera Speed", "How fast the camera moves and turns.", [1, 2, 3, 4, 5], 3, (v) => `${v}`),
      choice("time", "Time", "Frozen holds the world still. Animated lets the world move (wind, water, characters) while you frame the shot.",
        ["Frozen", "Animated"]),
      choice("look", "Look at Camera", "Everyone nearby looks into the lens. Head & Eyes turns their heads and eyes; Eyes Only moves just their eyes.",
        ["Off", "Head & Eyes", "Eyes Only"]),
      slider("fog", "Fog", "Mist over the scene: far things fade into it first, and it takes the colour of the sky.",
        range(0, 100, 5), 0, percent),
    ],
  },
  {
    id: "lens",
    title: "Lens",
    options: [
      choice("dof", "Depth of Field", "Blurs what is nearer or farther than the focus, like a real lens.", ["Off", "On"]),
      choice("focusMode", "Focus", "Auto keeps sharp whatever is in the middle of the frame. Manual uses the distance below.",
        ["Auto", "Manual"], 0, (v) => v.dof === 1),
      slider("focus", "Focus Distance", "How far from the camera the picture is sharpest.", FOCUS, 5,
        (v) => (v < 1 ? `${Math.round(v * 100)} cm` : `${v} m`), (v) => v.dof === 1 && v.focusMode === 1),
      slider("aperture", "Aperture", "Lower f-numbers blur the background more. Longer focal lengths blur more too.",
        APERTURES, 2.8, (v) => `f/${v}`, (v) => v.dof === 1),
      choice("bokeh", "Bokeh", "The shape the out-of-focus lights take: round, the Triforce, or the tall ovals of an anamorphic cinema lens.",
        ["Round", "Triforce", "Anamorphic"], 0, (v) => v.dof === 1),
      choice("fisheye", "Fisheye", "Bends the picture out from the middle, like a fisheye lens. Strongest at short focal lengths (12 to 18 mm).",
        ["Off", "On"]),
      slider("diffusion", "Diffusion", "A mist filter on the lens: lights glow softly and the darks turn gentle, as in films of the 1970s.",
        range(0, 100, 5), 0, percent),
      slider("zoomBlur", "Zoom Blur", "Streaks out from the middle as if the zoom ring turned during the exposure: speed and impact.",
        range(0, 100, 5), 0, percent),
    ],
  },
  {
    id: "filter",
    title: "Film",
    options: [
      choice("filter", "Film", "A film look for the whole photo.", FILTERS),
      slider("intensity", "Film Strength", "How strongly the film look is applied.", range(0, 100, 5), 100, percent,
        (v) => v.filter !== 0),
      slider("exposure", "Exposure", "Brightens or darkens the photo, in stops.", range(-2, 2, 0.1), 0,
        (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))),
      slider("contrast", "Contrast", "Separates the lights from the darks.", range(-50, 50, 5), 0, signed),
      slider("saturation", "Saturation", "How rich the colours are. All the way down is black and white.",
        range(-100, 100, 5), 0, signed),
      slider("temperature", "Temperature", "Cooler (blue) or warmer (amber) light.", range(-50, 50, 5), 0, signed),
      slider("vignette", "Vignette", "Darkens the corners to draw the eye to the middle.", range(0, 100, 5), 0, percent),
      slider("aberration", "Chromatic Aberration", "Splits colours at the edges, like an old lens.", range(0, 100, 5), 0,
        percent),
    ],
  },
  {
    id: "frame",
    title: "Frame",
    options: [
      choice("aspect", "Aspect Ratio", "The shape of the photo: it is saved at exactly this shape, cropped to the frame.",
        ASPECTS.map((a) => a.name)),
      choice("border", "Border", "A frame drawn around the photo.",
        ["None", "Fine White", "Gallery Black", "Instant Film", "Gold Line", "Cinema Film"]),
      choice("grid", "Composition Guide", "Lines to help you compose. Never in the saved photo.",
        ["None", "Rule of Thirds", "Golden Ratio", "Centre", "Diagonals"]),
    ],
  },
];

/** The settings that are the moment's, not the photographer's: never kept for the next time. */
export const NOT_KEPT = new Set(["focal", "look", "fog", "zoomBlur"]);

/** Every option by its id. */
export function optionOf(id: string): Option | undefined {
  for (const t of TABS) for (const o of t.options) if (o.id === id) return o;
  return undefined;
}

export function defaults(): Values {
  const v: Values = {};
  for (const t of TABS) for (const o of t.options) v[o.id] = o.def;
  return v;
}

export function visibleOptions(tab: Tab, v: Values): Option[] {
  return tab.options.filter((o) => !o.when || o.when(v));
}

/** The value one step from `value` (dir -1 or 1), held at the ends; a choice wraps round. */
export function step(o: Option, value: number, dir: number): number {
  let i = o.steps.indexOf(value);
  if (i < 0) {
    // the nearest step
    i = 0;
    for (let k = 1; k < o.steps.length; k++) if (Math.abs(o.steps[k] - value) < Math.abs(o.steps[i] - value)) i = k;
  }
  let j = i + dir;
  if (o.kind === "choice") j = (j + o.steps.length) % o.steps.length;
  else j = Math.max(0, Math.min(o.steps.length - 1, j));
  return o.steps[j];
}

/** Where a value sits along its option, 0 to 1 (a slider's bar). */
export function share(o: Option, value: number): number {
  const i = o.steps.indexOf(value);
  return o.steps.length > 1 && i >= 0 ? i / (o.steps.length - 1) : 0;
}

/** The vertical field of view of a focal length on a 35 mm frame (24 mm high). */
export function fovOf(focalMM: number): number {
  return (2 * Math.atan(12 / focalMM) * 180) / Math.PI;
}

/** The focal length nearest a vertical field of view. */
export function focalOf(fov: number): number {
  const exact = 12 / Math.tan((fov * Math.PI) / 360);
  let best = FOCAL_LENGTHS[0];
  for (const f of FOCAL_LENGTHS) if (Math.abs(f - exact) < Math.abs(best - exact)) best = f;
  return best;
}
