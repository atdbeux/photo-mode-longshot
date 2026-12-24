// Photo Mode's screens, in the manner of the PS5's first-party photo modes: a slim dark column on the left (tabs on
// top, one setting a row, its value on the right with a hairline slider, the setting's help at the foot), a quiet bar
// of button prompts at the bottom right, toasts at the top. Button glyphs are drawn, not typed, so every controller's
// shapes show whatever the font has. All of it is on the HUD: never in a saved photo.

import type { PadDevice } from "longshot";
import { Box, Canvas, Icon, Text, h, measure, screen, styles, type Draw, type IconName, type UiNode } from "longshot/ui";
import { BORDER_INSETS, FILTER_HELP, TABS, ratioOf, share, visibleOptions, type Values } from "./options.ts";

// ---- palette ----

const INK = "#f2eee6";
const SOFT = "#b9b4aa";
const DIM = "#7d796f";
const GOLD = "#d9bd74";
const GLASS = "#0b0d10e0";
const LINE = "#ffffff17";
const KEY_FILL = "#ece7dc";
const KEY_INK = "#16181b";

const PANEL_W = 456;
const ROW_H = 50;
const CHROME_H = 217; // the panel without its rows: title, tabs, the two rules and the help
const ROW_SLIDER_H = 62;
/** The tallest tab's rows, every one of its settings shown. */
const ROWS_H = 16 + Math.max(...TABS.map((t) => t.options.reduce((n, o) => n + (o.kind === "slider" ? ROW_SLIDER_H : ROW_H), 0)));
const PAD_X = 30;

const s = styles({
  panel: {
    flexDirection: "column", size: { width: PANEL_W }, background: GLASS, borderRadius: 6, overflow: "clip",
    boxShadow: { y: 12, blur: 40, color: "#00000066" },
    enter: { opacity: [0, 1], translate: [{ x: -24 }, { x: 0 }], duration: 0.28, easing: "ease-out" },
    exit: { opacity: [1, 0], translate: [{ x: 0 }, { x: -24 }], duration: 0.18, easing: "ease-in" },
  },
  header: {
    flexDirection: "row", justifyContent: "spaceBetween", alignItems: "center",
    padding: { left: PAD_X, right: PAD_X, top: 24, bottom: 18 },
  },
  title: { font: "game", fontSize: 21, letterSpacing: 3.5, color: INK },
  status: { flexDirection: "row", alignItems: "center", gap: 7 },
  statusText: { fontSize: 12, letterSpacing: 2, color: SOFT },
  statusDot: { size: { width: 6, height: 6 }, borderRadius: 3 },
  tabs: {
    flexDirection: "row", alignItems: "center", justifyContent: "spaceBetween", gap: 10,
    padding: { left: 18, right: 18 }, size: { height: 48 },
  },
  tabList: { flexDirection: "row", flexGrow: 1, justifyContent: "spaceBetween", alignItems: "stretch", size: { height: 48 }, padding: { left: 4, right: 4 } },
  tab: { flexDirection: "column", alignItems: "center", justifyContent: "spaceBetween", padding: { top: 15 } },
  tabText: { fontSize: 12, letterSpacing: 1.5, color: DIM, textWrapMode: "noWrap" },
  tabTextOn: { color: INK, fontWeight: "bold" },
  tabBar: { size: { width: 28, height: 2 }, borderRadius: 1, background: "transparent" },
  tabBarOn: { background: GOLD },
  rule: { size: { height: 1 }, background: LINE },
  // the panel hangs from a fixed top (where the tallest tab's panel starts), so the title and tabs never move when a
  // tab is shorter: only its foot does
  hanger: { flexDirection: "column", justifyContent: "flexStart", size: { width: PANEL_W, height: ROWS_H + CHROME_H } },
  rows: { flexDirection: "column", padding: { top: 8, bottom: 8 } },
  row: { flexDirection: "column", justifyContent: "center", padding: { left: PAD_X, right: PAD_X - 6 }, size: { height: ROW_H } },
  rowSlider: { size: { height: ROW_SLIDER_H } },
  rowOn: { background: "#ffffff0d" },
  accent: { position: "absolute", inset: { left: 0, top: 10, bottom: 10 }, size: { width: 3 }, background: GOLD, borderRadius: 2 },
  line: { flexDirection: "row", justifyContent: "spaceBetween", alignItems: "center" },
  label: { fontSize: 16, color: SOFT, textWrapMode: "noWrap" },
  labelOn: { color: INK },
  value: { flexDirection: "row", alignItems: "center", gap: 6 },
  valueText: { fontSize: 16, color: INK, fontVariantNumeric: "tabular", textWrapMode: "noWrap" },
  valueTextOn: { color: GOLD },
  chevron: { fontSize: 13, color: GOLD },
  chevronOff: { fontSize: 13, color: "transparent" },
  track: {
    flexDirection: "row", size: { height: 2 }, background: "#ffffff1c", borderRadius: 1,
    margin: { top: 9, right: 6 }, overflow: "clip",
  },
  fill: { size: { height: 2 }, background: "#ffffff70" },
  fillOn: { background: GOLD },
  // the help has room for three lines, so the panel changes length only with its rows
  help: { padding: { left: PAD_X, right: PAD_X, top: 14, bottom: 20 }, size: { height: 98 } },
  helpText: { fontSize: 14, lineHeight: 1.45, color: SOFT },
  bar: {
    flexDirection: "row", alignItems: "center", gap: 22, background: "#0b0d10b8", borderRadius: 999,
    padding: { left: 20, right: 22, top: 9, bottom: 9 },
    enter: { opacity: [0, 1], duration: 0.25 }, exit: { opacity: [1, 0], duration: 0.15 },
  },
  hint: { flexDirection: "row", alignItems: "center", gap: 8 },
  hintText: { fontSize: 14, color: INK, textWrapMode: "noWrap" },
  toast: {
    flexDirection: "row", alignItems: "center", gap: 10, background: GLASS, borderRadius: 999,
    padding: { left: 18, right: 22, top: 10, bottom: 10 },
    enter: { opacity: [0, 1], translate: [{ y: -12 }, { y: 0 }], duration: 0.22, easing: "ease-out" },
    exit: { opacity: [1, 0], duration: 0.3 },
  },
  toastIcon: { fontSize: 16, color: GOLD },
  toastText: { fontSize: 15, color: INK, textWrapMode: "noWrap" },
  splash: {
    flexDirection: "column", alignItems: "center", gap: 14,
    enter: { opacity: [0, 1], scale: [1.04, 1], duration: 0.4, easing: "ease-out" },
    exit: { opacity: [1, 0], duration: 0.45 },
  },
  splashTitle: { font: "game", fontSize: 46, letterSpacing: 10, color: INK },
  splashRule: { size: { width: 140, height: 1 }, background: GOLD },
  splashSub: { fontSize: 13, letterSpacing: 5, color: SOFT },
  keyCap: { fontSize: 12, fontWeight: "bold" },
});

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

const GLYPH_H = 26;

function keyText(k: string): string {
  const named: Record<string, string> = { Backspace: "Bksp", PageUp: "PgUp", PageDown: "PgDn" };
  return named[k] ?? k;
}

function glyphWidth(f: Family, b: Btn, keys: Keys): number {
  if (f === "keys") {
    const t = keyText(keys[b] ?? "?");
    return Math.max(GLYPH_H, Math.ceil(measure(t, s.keyCap).width) + 16);
  }
  if (b === "l" || b === "r" || b === "zl" || b === "zr") return 36;
  return GLYPH_H;
}

function drawGlyph(d: Draw, f: Family, b: Btn, keys: Keys, w: number): void {
  const cx = w / 2, cy = GLYPH_H / 2;
  const centred = (t: string, size: number, color: `#${string}`) => {
    const m = d.measure(t, { size, weight: "bold" });
    d.text(t, { x: cx, y: cy - m.height / 2, size, weight: "bold", color, align: "center" });
  };
  if (f === "keys") {
    d.rect({ x: 0.75, y: 1.75, w: w - 1.5, h: GLYPH_H - 3.5, radius: 5, fill: "#ffffff12", stroke: "#ffffffb0", lineWidth: 1.5 });
    centred(keyText(keys[b] ?? "?"), 12, INK);
    return;
  }
  if (b === "dpad") {
    d.rect({ x: cx - 11, y: cy - 4, w: 22, h: 8, radius: 2, fill: KEY_FILL });
    d.rect({ x: cx - 4, y: cy - 11, w: 8, h: 22, radius: 2, fill: KEY_FILL });
    d.circle({ x: cx, y: cy, r: 2, fill: "#9a958b" });
    return;
  }
  if (b === "ls" || b === "rs") {
    d.circle({ x: cx, y: cy, r: 11.5, stroke: KEY_FILL, lineWidth: 2 });
    d.circle({ x: cx, y: cy, r: 6.5, fill: "#ffffff22" });
    centred(b === "ls" ? "L" : "R", 11, INK);
    return;
  }
  if (b === "l" || b === "r" || b === "zl" || b === "zr") {
    const t = (f === "ps" ? PS : f === "xbox" ? XBOX : NINTENDO)[b] ?? "";
    d.rect({ x: 1, y: 3, w: w - 2, h: GLYPH_H - 6, radius: 6, fill: KEY_FILL });
    centred(t, 12, KEY_INK);
    return;
  }
  // a face button
  d.circle({ x: cx, y: cy, r: 12, fill: KEY_FILL });
  if (f === "ps") {
    const ink = KEY_INK;
    if (b === "b") { // cross
      d.line({ x1: cx - 5, y1: cy - 5, x2: cx + 5, y2: cy + 5, color: ink, lineWidth: 2.2 });
      d.line({ x1: cx + 5, y1: cy - 5, x2: cx - 5, y2: cy + 5, color: ink, lineWidth: 2.2 });
    } else if (b === "a") { // circle
      d.circle({ x: cx, y: cy, r: 5.5, stroke: ink, lineWidth: 2 });
    } else if (b === "y") { // square
      d.rect({ x: cx - 5, y: cy - 5, w: 10, h: 10, stroke: ink, lineWidth: 2 });
    } else { // triangle
      d.path({ points: [[cx, cy - 6], [cx + 6, cy + 4.5], [cx - 6, cy + 4.5]], closed: true, stroke: ink, lineWidth: 2 });
    }
    return;
  }
  centred((f === "xbox" ? XBOX : NINTENDO)[b] ?? "", 13, KEY_INK);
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
  frozen: boolean;
  device: PadDevice;
  keys: Keys;
}

export function Panel(p: PanelState): UiNode {
  const tab = TABS[p.tab];
  const opts = visibleOptions(tab, p.values);
  const at = Math.min(p.row, opts.length - 1);
  const sel = opts[at];
  const help = sel?.id === "filter" ? FILTER_HELP[p.values.filter] ?? sel.help : sel?.help ?? "";

  const rows = opts.map((o, i) => {
    const on = i === at;
    const v = p.values[o.id];
    const children: UiNode[] = [
      on ? h(Box, { style: s.accent }) : null,
      h(Box, { style: s.line },
        h(Text, { style: [s.label, on && s.labelOn] }, o.label),
        h(Box, { style: s.value },
          h(Icon, { name: "chevron-left", style: on ? s.chevron : s.chevronOff }),
          h(Text, { style: [s.valueText, on && s.valueTextOn] }, o.show(v)),
          h(Icon, { name: "chevron-right", style: on ? s.chevron : s.chevronOff }),
        ),
      ),
    ];
    if (o.kind === "slider") {
      children.push(h(Box, { style: s.track },
        h(Box, { style: [s.fill, on && s.fillOn, { size: { width: `${Math.round(share(o, v) * 1000) / 10}%` } }] })));
    }
    return h(Box, { key: o.id, style: [s.row, o.kind === "slider" && s.rowSlider, on && s.rowOn] }, ...children);
  });

  return h(Box, { style: s.hanger }, h(Box, { style: s.panel },
    h(Box, { style: s.header },
      h(Text, { style: s.title }, "PHOTO MODE"),
      h(Box, { style: s.status },
        h(Box, { style: [s.statusDot, { background: p.frozen ? "#8fb4ff" : "#8fd19e" }] }),
        h(Text, { style: s.statusText }, p.frozen ? "FROZEN" : "LIVE"),
      ),
    ),
    h(Box, { style: s.tabs },
      h(Glyph, { device: p.device, b: "l", keys: p.keys }),
      h(Box, { style: s.tabList },
        ...TABS.map((t, i) => h(Box, { key: t.id, style: s.tab },
          h(Text, { style: [s.tabText, i === p.tab && s.tabTextOn] }, t.title.toUpperCase()),
          h(Box, { style: [s.tabBar, i === p.tab && s.tabBarOn] }),
        )),
      ),
      h(Glyph, { device: p.device, b: "r", keys: p.keys }),
    ),
    h(Box, { style: s.rule }),
    h(Box, { style: s.rows }, ...rows),
    h(Box, { style: s.rule }),
    h(Box, { style: s.help }, h(Text, { style: s.helpText }, help)),
  ));
}

// ---- the prompts ----

function Hint(p: { device: PadDevice; keys: Keys; bs: readonly Btn[]; label: string }): UiNode {
  return h(Box, { style: s.hint },
    ...p.bs.map((b) => h(Glyph, { key: b, device: p.device, b, keys: p.keys })),
    h(Text, { style: s.hintText }, p.label),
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
  return h(Box, { style: s.bar }, ...items);
}

// ---- messages ----

export function Toast(p: { text: string; icon?: IconName }): UiNode {
  return h(Box, { style: s.toast },
    p.icon ? h(Icon, { name: p.icon, style: s.toastIcon }) : null,
    h(Text, { style: s.toastText }, p.text),
  );
}

export function Splash(): UiNode {
  return h(Box, { style: s.splash },
    h(Text, { style: s.splashTitle }, "PHOTO MODE"),
    h(Box, { style: s.splashRule }),
    h(Text, { style: s.splashSub }, "CAPTURE YOUR LEGEND"),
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
