// Photo Mode's screens, in the manner of the game's own menus: a parchment header with the tabs on it, a wooden panel of
// plates (a setting's name on the left, its value in a dark well on the right), the chosen value in the white frame with
// the blue light, the setting's help at the foot, and a dark bar of button prompts in the corner. The art is Photo Mode's
// own (images/, drawn by tools/ui-art/make-ui.py); the separator's knot is the game's, read from the player's copy, as its
// font is. Button glyphs are drawn, not typed, so every controller's shapes show whatever the font has. All of it is on
// the HUD: never in a saved photo.

import type { PadDevice } from "longshot";
import { Box, Canvas, Icon, Image, Text, h, measure, screen, styles, type Color, type Draw, type StyleRef, type IconName, type UiNode } from "longshot/ui";
import { BORDER_INSETS, FILTER_HELP, TABS, ratioOf, share, visibleOptions, type Option, type Values } from "./options.ts";

// ---- palette ----

const INK = "#fcf7df";
const DIM = "#948c73"; // the side of a switch that is not chosen
const SOFT = "#f1e8cd";
const SHADE = "#1408008c"; // a text's shadow
const WORN = "#8a6f40";
const GOLD = "#d9bd74";
const KEY_FILL = "#fffae4";
const KEY_INK = "#1f1b12";

// ---- the panel's places, in virtual px (as its art is drawn) ----

const PANEL_W = 570;
const HEADER_W = 630; // the parchment, wider than the panel by its curls
const OVER = (HEADER_W - PANEL_W) / 2;
const LEFT = 26; // from the screen's left edge to the parchment
const ROWS_Y = 146;
const ROW_W = 530;
const ROW_H = 46;
const ROW_STEP = 54;
const ROW_X = OVER + (PANEL_W - ROW_W) / 2;
const WELL_X = 275; // the value's well in its plate
const WELL_W = 252;
const FILL = { x: 277, y: 6, w: 248, h: 34 };
const GAUGE_W = 140; // a slider's bar; its number stands on the dark beside it, never on the bar
const CURSOR = { pad: 22, w: 298, h: 86 };
const KNOT_H = 34;
const HELP_H = 136; // room for four lines, so the panel changes length only with its rows
const TAB_X = 62;
const TAB_W = (HEADER_W - 2 * TAB_X) / TABS.length;

const art = (name: string) => `images/${name}.png`;

// The game's menus are set in Cetra. Of the game's fonts, Longshot takes the one nearest a text's weight: Cetra is its
// 500 (400 and 600 or more are Clarimo).
const CETRA = 500;

const s = styles({
  hanger: { size: { width: LEFT + HEADER_W, height: 960 }, font: "game" },
  panel: {
    position: "absolute", inset: { left: LEFT, top: 0 }, size: { width: HEADER_W, height: 960 }, color: INK,
    enter: { opacity: [0, 1], translate: [{ y: -30 }, { y: 0 }], duration: 0.26, easing: "ease-out" },
    exit: { opacity: [1, 0], translate: [{ y: 0 }, { y: -30 }], duration: 0.18, easing: "ease-in" },
  },
  back: { position: "absolute", inset: { left: 0, top: 0 }, size: { width: HEADER_W, height: 960 } },
  title: {
    position: "absolute", inset: { left: 0, top: 13 }, size: { width: HEADER_W, height: 40 },
    alignItems: "center", justifyContent: "center",
  },
  titleText: { fontSize: 33, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  tabs: {
    position: "absolute", inset: { left: 0, top: 62 }, size: { width: HEADER_W, height: 44 }, flexDirection: "row",
    alignItems: "center",
  },
  tabKey: { size: { width: TAB_X }, alignItems: "center", justifyContent: "center" },
  tab: { size: { width: TAB_W }, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 26, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  row: { position: "absolute", size: { width: ROW_W, height: ROW_H }, flexDirection: "row", alignItems: "center" },
  label: { size: { width: WELL_X }, padding: { left: 16, top: 3 } },
  labelText: { fontSize: 25, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  well: { size: { width: WELL_W }, padding: { top: 3 }, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  number: { size: { width: WELL_W }, padding: { left: GAUGE_W + 4, top: 3 }, alignItems: "center", justifyContent: "center" },
  side: { size: { width: WELL_W / 2 }, alignItems: "center", justifyContent: "center" },
  valueText: { fontSize: 25, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  valueOff: { color: DIM },
  help: { position: "absolute", size: { width: ROW_W - 16 }, flexDirection: "column" },
  helpText: { fontSize: 23, fontWeight: CETRA, lineHeight: 1.3, color: SOFT },
  // the prompts, in the corner as the game's are
  bar: {
    flexDirection: "row", alignItems: "center", gap: 34, font: "game", size: { height: 62 },
    padding: { left: 110, right: 42 },
    enter: { opacity: [0, 1], duration: 0.25 }, exit: { opacity: [1, 0], duration: 0.15 },
  },
  fill: { position: "absolute", inset: { left: 0, top: 0, right: 0, bottom: 0 } },
  hint: { flexDirection: "row", alignItems: "center", gap: 10 },
  hintText: { fontSize: 26, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  toast: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14, font: "game",
    size: { width: 780, height: 64 },
    enter: { opacity: [0, 1], translate: [{ y: -12 }, { y: 0 }], duration: 0.22, easing: "ease-out" },
    exit: { opacity: [1, 0], duration: 0.3 },
  },
  toastIcon: { fontSize: 20, color: GOLD },
  toastText: { fontSize: 25, fontWeight: CETRA, color: INK, textWrapMode: "noWrap" },
  splash: {
    size: { width: 860, height: 220 }, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6,
    font: "game",
    enter: { opacity: [0, 1], scale: [1.04, 1], duration: 0.4, easing: "ease-out" },
    exit: { opacity: [1, 0], duration: 0.45 },
  },
  splashTitle: { fontSize: 68, fontWeight: CETRA, color: INK },
  splashSub: { fontSize: 29, fontWeight: CETRA, color: SOFT },
  shade: { position: "absolute", inset: { left: 0, top: 0, right: 0, bottom: 0 }, color: SHADE },
  shadeLeft: { translate: { x: -1, y: 1 } },
  shadeRight: { translate: { x: 1, y: 1 } },
  shadeUnder: { translate: { x: 0, y: 2 } },
  keyCap: { fontSize: 14, fontWeight: "bold" },
});

/** A text over its shadow, soft and close as the game's: dark copies of it a pixel or two away. */
function Shaded(p: { style: StyleRef; text: string }): UiNode {
  return h(Box, {},
    ...[s.shadeLeft, s.shadeRight, s.shadeUnder].map((at, i) => h(Text, { key: i, style: [p.style, s.shade, at] }, p.text)),
    h(Text, { key: "ink", style: p.style }, p.text),
  );
}

// ---- the buttons ----

export type Btn = "a" | "b" | "x" | "y" | "l" | "r" | "zl" | "zr" | "ls" | "rs" | "dpad";

/** The keyboard's keys for the buttons (from the mod's keybinds). */
export type Keys = Partial<Record<Btn, string>>;

// Longshot puts the Switch's buttons where they are on the pad: its A is the right face button on every controller
const XBOX: Partial<Record<Btn, string>> = { a: "B", b: "A", x: "Y", y: "X", l: "LB", r: "RB", zl: "LT", zr: "RT" };
const NINTENDO: Partial<Record<Btn, string>> = { a: "A", b: "B", x: "X", y: "Y", l: "L", r: "R", zl: "ZL", zr: "ZR" };
const PS: Partial<Record<Btn, string>> = { l: "L1", r: "R1", zl: "L2", zr: "R2" };

type Family = "ps" | "xbox" | "nintendo" | "keys";

function familyOf(device: PadDevice): Family {
  if (device === "ps4" || device === "ps5") return "ps";
  if (device === "xbox" || device === "steamDeck") return "xbox";
  if (device === "keyboard") return "keys";
  return "nintendo";
}

const GLYPH_H = 32;

function keyText(k: string): string {
  const named: Record<string, string> = { Backspace: "Bksp", PageUp: "PgUp", PageDown: "PgDn" };
  return named[k] ?? k;
}

function glyphWidth(f: Family, b: Btn, keys: Keys): number {
  if (f === "keys") {
    const t = keyText(keys[b] ?? "?");
    return Math.max(GLYPH_H, Math.ceil(measure(t, s.keyCap).width) + 16);
  }
  if (b === "l" || b === "r" || b === "zl" || b === "zr") return 34;
  return GLYPH_H;
}

function drawGlyph(d: Draw, f: Family, b: Btn, keys: Keys, w: number): void {
  const cx = w / 2, cy = GLYPH_H / 2;
  const centred = (t: string, size: number, color: `#${string}`) => {
    const m = d.measure(t, { size, weight: "bold" });
    d.text(t, { x: cx, y: cy - m.height / 2, size, weight: "bold", color, align: "center" });
  };
  if (f === "keys") {
    d.rect({ x: 1, y: 2, w: w - 2, h: GLYPH_H - 4, radius: 6, fill: KEY_FILL });
    centred(keyText(keys[b] ?? "?"), 14, KEY_INK);
    return;
  }
  if (b === "dpad") {
    d.rect({ x: cx - 13, y: cy - 4.5, w: 26, h: 9, radius: 2, fill: KEY_FILL });
    d.rect({ x: cx - 4.5, y: cy - 13, w: 9, h: 26, radius: 2, fill: KEY_FILL });
    return;
  }
  if (b === "ls" || b === "rs") {
    // the stick from above, on its foot
    d.rect({ x: cx - 5, y: cy + 8, w: 10, h: 6, radius: 2, fill: KEY_FILL });
    d.circle({ x: cx, y: cy - 1, r: 13, fill: KEY_FILL });
    d.circle({ x: cx, y: cy - 1, r: 10, stroke: KEY_INK, lineWidth: 1.6 });
    d.text(b === "ls" ? "L" : "R", { x: cx, y: cy - 1 - d.measure("L", { size: 13, weight: "bold" }).height / 2, size: 13,
      weight: "bold", color: KEY_INK, align: "center" });
    return;
  }
  if (b === "l" || b === "r" || b === "zl" || b === "zr") {
    // the game's: a round top and a flat foot
    const t = (f === "ps" ? PS : f === "xbox" ? XBOX : NINTENDO)[b] ?? "";
    d.rect({ x: 3, y: 2, w: w - 6, h: 22, radius: 11, fill: KEY_FILL });
    d.rect({ x: 3, y: 13, w: w - 6, h: 17, radius: 4, fill: KEY_FILL });
    centred(t, 14, KEY_INK);
    return;
  }
  // a face button
  d.circle({ x: cx, y: cy, r: 14.5, fill: KEY_FILL });
  if (f === "ps") {
    const ink = KEY_INK;
    if (b === "b") { // cross
      d.line({ x1: cx - 6.5, y1: cy - 6.5, x2: cx + 6.5, y2: cy + 6.5, color: ink, lineWidth: 2.4 });
      d.line({ x1: cx + 6.5, y1: cy - 6.5, x2: cx - 6.5, y2: cy + 6.5, color: ink, lineWidth: 2.4 });
    } else if (b === "a") { // circle
      d.circle({ x: cx, y: cy, r: 7, stroke: ink, lineWidth: 2.6 });
    } else if (b === "y") { // square
      d.rect({ x: cx - 6, y: cy - 6, w: 12, h: 12, stroke: ink, lineWidth: 2.4 });
    } else { // triangle
      d.path({ points: [[cx, cy - 8], [cx + 7.5, cy + 5], [cx - 7.5, cy + 5]], closed: true, stroke: ink, lineWidth: 2.4 });
    }
    return;
  }
  centred((f === "xbox" ? XBOX : NINTENDO)[b] ?? "", 17, KEY_INK);
}

export function Glyph(p: { device: PadDevice; b: Btn; keys: Keys }): UiNode {
  const f = familyOf(p.device);
  const w = glyphWidth(f, p.b, p.keys);
  return h(Canvas, { style: { size: { width: w, height: GLYPH_H } }, onDraw: (d: Draw) => drawGlyph(d, f, p.b, p.keys, w) });
}

// ---- the panel ----

export interface PanelState {
  tab: number;
  row: number;
  values: Values;
  device: PadDevice;
  keys: Keys;
}

export function Panel(p: PanelState): UiNode {
  const tab = TABS[p.tab];
  const opts = visibleOptions(tab, p.values);
  const at = Math.min(p.row, opts.length - 1);
  const sel = opts[at];
  const help = sel?.id === "filter" ? FILTER_HELP[p.values.filter] ?? sel.help : sel?.help ?? "";

  const foot = ROWS_Y + opts.length * ROW_STEP;
  const bottom = foot + KNOT_H + HELP_H;

  const onDraw = (d: Draw) => {
    d.clip({ x: OVER, y: 60, w: PANEL_W, h: bottom - 60 }, (k) => k.image(art("panel"), { x: OVER, y: 60, w: PANEL_W, h: 820, fit: "fill" }));
    d.line({ x1: OVER + 4, y1: bottom - 1, x2: OVER + PANEL_W - 4, y2: bottom - 1, color: "#6e5231", lineWidth: 2 });
    d.image(art("header"), { x: 0, y: 0, w: HEADER_W, h: 170, fit: "fill" });
    d.image(art("tab"), { x: TAB_X + TAB_W * p.tab + 2, y: 46, w: TAB_W - 4, h: 72, fit: "fill" });
    opts.forEach((o, i) => drawRow(d, o, p.values[o.id], ROW_X, ROWS_Y + i * ROW_STEP));
    if (at >= 0) {
      d.image(art("cursor"), { x: ROW_X + WELL_X - 1.5 - CURSOR.pad, y: ROWS_Y + at * ROW_STEP + 2 - CURSOR.pad,
        w: CURSOR.w, h: CURSOR.h, fit: "fill" });
    }
    knot(d, HEADER_W / 2, foot + KNOT_H / 2 - 4, ROW_W - 40, WORN);
  };

  return h(Box, { style: s.hanger }, h(Box, { style: s.panel },
    h(Canvas, { style: s.back, onDraw }),
    h(Box, { style: s.title }, h(Shaded, { style: s.titleText, text: "Photo Mode" })),
    h(Box, { style: s.tabs },
      h(Box, { style: s.tabKey }, h(Glyph, { device: p.device, b: "l", keys: p.keys })),
      ...TABS.map((t) => h(Box, { key: t.id, style: s.tab }, h(Shaded, { style: s.tabText, text: t.title }))),
      h(Box, { style: s.tabKey }, h(Glyph, { device: p.device, b: "r", keys: p.keys })),
    ),
    ...opts.map((o, i) => h(Box, { key: o.id, style: [s.row, { inset: { left: ROW_X, top: ROWS_Y + i * ROW_STEP } }] },
      h(Box, { style: s.label }, h(Shaded, { style: s.labelText, text: o.label })),
      isSwitch(o)
        ? h(Box, { style: s.well }, ...o.steps.map((v) => h(Box, { key: v, style: s.side },
          v === p.values[o.id] ? h(Shaded, { style: s.valueText, text: o.show(v) })
            : h(Text, { style: [s.valueText, s.valueOff] }, o.show(v)))))
        : h(Box, { style: o.kind === "slider" ? s.number : s.well },
          h(Shaded, { style: s.valueText, text: o.show(p.values[o.id]) })),
    )),
    h(Box, { style: [s.help, { inset: { left: ROW_X + 8, top: foot + KNOT_H } }] }, h(Shaded, { style: s.helpText, text: help })),
  ));
}

/** A choice of two, both shown side by side as the game shows its On and Off. */
function isSwitch(o: Option): boolean {
  return o.kind === "choice" && o.steps.length === 2;
}

/** A setting's plate and its value's fill: a switch's chosen half, a slider filled as far as its value, or a choice whole
 *  with the game's arrows. */
function drawRow(d: Draw, o: Option, v: number, x: number, y: number): void {
  d.image(art("row"), { x, y, w: ROW_W, h: ROW_H, fit: "fill" });
  const f = { x: x + FILL.x, y: y + FILL.y, w: FILL.w, h: FILL.h };
  if (isSwitch(o)) {
    d.image(art("half"), { x: v === o.steps[0] ? f.x : f.x + f.w / 2, y: f.y, w: f.w / 2, h: f.h, fit: "fill" });
    return;
  }
  if (o.kind === "slider") {
    const g = { ...f, y: f.y + 4, w: GAUGE_W, h: f.h - 8 };
    d.rect({ ...g, fill: "#3b3321" });
    d.clip({ ...g, w: Math.max(5, g.w * share(o, v)) }, (k) => k.image(art("value"), { ...g, fit: "fill" }));
    return;
  }
  d.image(art("value"), { ...f, fit: "fill" });
  const cy = f.y + f.h / 2;
  for (const [ax, dir] of [[f.x + 9, -1], [f.x + f.w - 9, 1]] as const) {
    d.path({ points: [[ax, cy], [ax - dir * 7, cy - 7], [ax - dir * 7, cy + 7]], closed: true, fill: INK });
  }
}

/** The game's separator: a thin rule with its knot in the middle and a dot at each end. */
function knot(d: Draw, cx: number, cy: number, w: number, color: Color): void {
  for (const dir of [-1, 1]) {
    d.line({ x1: cx + dir * 62, y1: cy, x2: cx + dir * (w / 2 - 8), y2: cy, color, lineWidth: 1.5 });
    d.circle({ x: cx + dir * w / 2, y: cy, r: 2, fill: color });
  }
  d.image("uiTexture:OptionSeparateMark_00", { x: cx - 62, y: cy - 17, w: 124, h: 34, fit: "contain", tint: color });
}

// ---- the prompts ----

function Hint(p: { device: PadDevice; keys: Keys; bs: readonly Btn[]; label: string }): UiNode {
  return h(Box, { style: s.hint },
    h(Shaded, { style: s.hintText, text: p.label }),
    ...p.bs.map((b) => h(Glyph, { key: b, device: p.device, b, keys: p.keys })),
  );
}

export function ControlsBar(p: { device: PadDevice; keys: Keys; panel: boolean; control: boolean }): UiNode {
  const kb = p.device === "keyboard";
  const k: Keys = kb ? { ...p.keys, ls: "WASD", rs: "Mouse" } : p.keys;
  const hint = (bs: readonly Btn[], label: string) => h(Hint, { key: label, device: p.device, keys: k, bs, label });
  const items: UiNode[] = p.control ? [hint(["ls", "rs"], "Back to Camera")] : p.panel
    ? [hint(["ls"], "Move"), hint(["rs"], "Look"), hint(["zl", "zr"], "Height"), hint(["a"], "Take Photo"),
      hint(["x"], "Hide Menu"), hint(["y"], "Reset"), hint(["b"], "Exit")]
    : [hint(["a"], "Take Photo"), hint(["x"], "Show Menu"), hint(["b"], "Exit")];
  return h(Box, { style: s.bar }, h(Image, { style: s.fill, src: art("bar"), fit: "fill" }), ...items);
}

// ---- messages ----

export function Toast(p: { text: string; icon?: IconName }): UiNode {
  return h(Box, { style: s.toast },
    h(Image, { style: s.fill, src: art("box"), fit: "fill" }),
    p.icon ? h(Icon, { name: p.icon, style: s.toastIcon }) : null,
    h(Shaded, { style: s.toastText, text: p.text }),
  );
}

export function Splash(): UiNode {
  return h(Box, { style: s.splash },
    h(Image, { style: s.fill, src: art("title"), fit: "fill" }),
    h(Shaded, { style: s.splashTitle, text: "Photo Mode" }),
    h(Canvas, { style: { size: { width: 560, height: 36 } }, onDraw: (d: Draw) => knot(d, 280, 18, 540, GOLD) }),
    h(Shaded, { style: s.splashSub, text: "Capture Your Legend" }),
  );
}

// ---- the focus point ----

/** The focus point while depth of field is on, in the middle of the screen: a ring (Auto: what is under it is sharp;
 *  Manual: dim, the distance is set by hand), drawn with a soft shadow so it reads on bright scenes. */
export function FocusPoint(p: { manual: boolean }): UiNode {
  const size = 72;
  return h(Canvas, {
    style: { size: { width: size, height: size } },
    onDraw: (d: Draw) => {
      const c = size / 2;
      const ink = p.manual ? "#ffffff66" : "#ffffffd9";
      // a soft shadow ring for bright scenes, then the ring, its four ticks and the dot
      d.circle({ x: c, y: c, r: 15, stroke: "#00000055", lineWidth: 3.5 });
      d.circle({ x: c, y: c, r: 15, stroke: ink, lineWidth: 1.5 });
      for (const [x1, y1, x2, y2] of [[c, c - 21, c, c - 17], [c, c + 17, c, c + 21], [c - 21, c, c - 17, c], [c + 17, c, c + 21, c]]) {
        d.line({ x1, y1, x2, y2, color: ink, lineWidth: 1.5 });
      }
      if (!p.manual) d.circle({ x: c, y: c, r: 2, fill: GOLD });
    },
  });
}

// ---- the composition guide ----

export function guideSize(): { w: number; h: number } {
  const sc = screen();
  if (!sc) return { w: 1920, h: 1080 };
  return { w: sc.width / sc.scale, h: sc.height / sc.scale };
}

export function drawGuide(d: Draw, kind: number, aspectIndex: number, border: number): void {
  const { w, h: hh } = guideSize();
  let x = 0, y = 0, cw = w, ch = hh;
  const ratio = ratioOf(aspectIndex);
  if (ratio > 0) {
    if (ratio > w / hh) { ch = w / ratio; y = (hh - ch) / 2; } else { cw = hh * ratio; x = (w - cw) / 2; }
  }
  // the picture inside the border, not the paper round it
  const [il, it, ir, ib] = BORDER_INSETS[border] ?? [0, 0, 0, 0];
  const m = Math.min(cw, ch);
  x += il * m;
  y += it * m;
  cw -= (il + ir) * m;
  ch -= (it + ib) * m;
  const color = "#ffffff59";
  const line = (x1: number, y1: number, x2: number, y2: number) => d.line({ x1, y1, x2, y2, color, lineWidth: 1 });
  if (kind === 1 || kind === 2) {
    const f = kind === 1 ? 1 / 3 : 0.381966;
    for (const t of [f, 1 - f]) {
      line(x + cw * t, y, x + cw * t, y + ch);
      line(x, y + ch * t, x + cw, y + ch * t);
    }
  } else if (kind === 3) {
    line(x + cw / 2 - 28, y + ch / 2, x + cw / 2 + 28, y + ch / 2);
    line(x + cw / 2, y + ch / 2 - 28, x + cw / 2, y + ch / 2 + 28);
    d.circle({ x: x + cw / 2, y: y + ch / 2, r: 5, stroke: color, lineWidth: 1 });
  } else if (kind === 4) {
    line(x, y, x + cw, y + ch);
    line(x + cw, y, x, y + ch);
  }
}

export function Guide(p: { kind: number; aspect: number; border: number }): UiNode {
  const { w, h: hh } = guideSize();
  return h(Canvas, { style: { size: { width: w, height: hh } }, onDraw: (d: Draw) => drawGuide(d, p.kind, p.aspect, p.border) });
}
