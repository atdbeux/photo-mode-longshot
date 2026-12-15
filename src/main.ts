// Photo Mode for Longshot: press L3 + R3 together on a controller to freeze the moment, frame it with a free camera, shape it
// with a real lens, a film look and a frame, and save it. Photos are saved as pm-<time>-<W>x<H>.png; Photo Developer
// (tools/photo-developer.ps1) crops each to exactly its aspect ratio as soon as it is saved.
// Built only on Longshot's mod API: camera.override, game.pause, ui.hideGameHud, input.pad.intercept, gfx.effect and
// gfx.screenshot; actors.pose and setPose turn heads and eyes to the lens (look.ts). The photographer's settings are kept in the mod's storage for the next time.

import camera from "longshot/camera";
import { type CameraOverride, type Effect, type GamePause, type Handle, type PadDevice, type Subscription, type Vec3 } from "longshot";
import { mapLoading, pause, state as gameState, update } from "longshot/game";
import gfx from "longshot/gfx";
import input from "longshot/input";
import log from "longshot/log";
import storage from "longshot/storage";
import { hideGameHud, mount, h, type IconName, type Mounted } from "longshot/ui";
import * as look from "./look.ts";
import {
  ASPECTS, NOT_KEPT, TABS, defaults, focalOf, fovOf, optionOf, ratioOf, step, visibleOptions, type Values,
} from "./options.ts";
import { ControlsBar, FocusPoint, Guide, Panel, Splash, Toast } from "./ui.ts";

const DEG = Math.PI / 180;
const SPEED = [0.35, 0.6, 1, 1.8, 3.2];
const MOVE = 4; // metres a second at speed 3
const TURN_X = 110; // degrees a second, stick at full tilt
const TURN_Y = 80;

// ---- the key that opens Photo Mode, always there ----

const openKey = input.action("photo_mode");

// ---- what Photo Mode holds while it is open ----

let open = false;
let view: CameraOverride | null = null;
let frozen: GamePause | null = null;
let hud: Handle | null = null;
let padFilter: Subscription | null = null;
let grade: Effect | null = null;
let dof: Effect | null = null;
let panelUi: Mounted | null = null;
let barUi: Mounted | null = null;
let guideUi: Mounted | null = null;
let toastUi: Mounted | null = null;
let splashUi: Mounted | null = null;
let thawUntil = 0; // a frozen world let run a moment, for heads to turn
let seed = Math.random(); // this visit's own wear for the Aged Print film

// the photo's settings: kept between visits and from one game to the next, as the console photo modes do
const values: Values = defaults();
let saveAt = 0; // when to keep the settings (a moment after the last change), 0 nothing to keep
let tab = 0;
let row = 0;
let menuShown = true;
let device: PadDevice = "nintendo"; // the controller's kind, for its button prompts

// the camera
let pos: Vec3 = { x: 0, y: 0, z: 0 };
let yaw = 0;
let pitch = 0;
let flash = 0;
let waitRelease = true; // the buttons that opened it are let go before anything else counts
let resetHeld = 0;

let shooting = false;
let dofCheckAt = 0; // when to ask the renderer whether depth of field runs
let focusUi: Mounted | null = null;
// what each screen part was last drawn with: a part is drawn again only when its own state changed
let barDrawn = "";
let focusDrawn = "";
let guideDrawn = "";

const tile: [number, number, number] = [1, 0, 0]; // (the shaders' tiles: one, the whole screen)

// ---- input: edges and held-key repeat ----

const prev: Record<string, boolean> = {};
const repeatAt: Record<string, number> = {};
let clock = 0;

function pressed(name: string, down: boolean): boolean {
  const was = prev[name] ?? false;
  prev[name] = down;
  return down && !was;
}

function repeating(name: string, down: boolean): boolean {
  const was = prev[name] ?? false;
  prev[name] = down;
  if (!down) return false;
  if (!was) {
    repeatAt[name] = clock + 0.38;
    return true;
  }
  if (clock >= (repeatAt[name] ?? 0)) {
    repeatAt[name] = clock + 0.075;
    return true;
  }
  return false;
}

// ---- the camera's maths ----

// The sticks as a console camera reads them: a dead zone (a stick at rest never quite reads 0, and a thumb resting on
// it trembles), a curve (half a tilt is about a quarter of the speed, so small corrections stay small), and an ease of
// the camera's speed toward the stick's (a thumb's tremor or a stick's noise is smoothed, never a jolt).
const DEAD_ZONE = 0.12;
const CURVE = 1.6;
const EASE_MOVE = 0.12; // seconds the movement takes to follow the stick (most of the way)
const EASE_TURN = 0.08;

/** A stick's deflection past its dead zone, round (both axes together, so diagonals stay true), on the curve. */
function shaped(s: { x: number; y: number }): { x: number; y: number } {
  const m = Math.hypot(s.x, s.y);
  if (m <= DEAD_ZONE) return { x: 0, y: 0 };
  const t = Math.min(1, (m - DEAD_ZONE) / (1 - DEAD_ZONE));
  const k = Math.pow(t, CURVE) / m;
  return { x: s.x * k, y: s.y * k };
}

/** How far toward its goal a value eases in `dt`, the same at any frame rate. */
function easeShare(dt: number, seconds: number): number {
  return 1 - Math.exp(-dt / seconds);
}

// the camera's eased speeds, as shares of full: movement (along the view, sideways, up) and turning
const vel = { fwd: 0, side: 0, up: 0, yaw: 0, pitch: 0 };

function forward(): Vec3 {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}

function lookFrom(eye: Vec3, at: Vec3) {
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  yaw = Math.atan2(dx / len, dz / len);
  pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
}

// ---- the effects ----

function gradeParams() {
  return {
    tile: [tile[0], tile[1], tile[2], 0],
    preset: values.filter, intensity: values.intensity / 100, exposure: values.exposure,
    contrast: values.contrast / 50, saturation: values.saturation / 100, temperature: values.temperature / 50,
    vignette: values.vignette / 100, aberration: values.aberration / 100,
    aspect: ratioOf(values.aspect), border: values.border, flash,
    // the fisheye bends the camera's own view, as wide as its focal length (tan of half its height: 12 mm over f)
    lens: [values.fisheye, 12 / values.focal, values.zoomBlur / 100, values.diffusion / 100], seed,
  };
}

function dofParams() {
  return {
    focus: values.focus, autoFocus: values.focusMode === 1 ? 0 : 1, focalMM: values.focal, fstop: values.aperture,
    maxCoc: 0.025, tileGrid: tile[0], tileCol: tile[1], tileRow: tile[2],
    blur: values.dof, bokeh: values.bokeh, fog: values.fog / 100,
  };
}

function applyEffects() {
  try {
    // a screen effect after the upscale: part of the game's picture, so in the saved photo (an output effect is not)
    if (!grade) grade = gfx.effect({ shader: "effects/grade.glsl", at: "afterUpscale", params: gradeParams() });
    else grade.set(gradeParams());
  } catch (e) {
    log.warn(`grade: ${e}`);
  }
  // depth of field and fog both read the scene's depth: one effect for the two
  if (values.dof === 1 || values.fog > 0) {
    try {
      if (!dof) {
        dof = gfx.effect({ shader: "effects/dof.glsl", at: "beforeUpscale", inputs: ["depth"], params: dofParams() });
        dofCheckAt = clock + 1.5;
      }
      else dof.set(dofParams());
    } catch (e) {
      log.warn(`depth: ${e}`);
      values.dof = 0;
      values.fog = 0;
      toast("Depth of field and fog aren't available on this game build", "warning");
    }
  } else if (dof) {
    dof.release();
    dof = null;
  }
}

function applyCamera() {
  if (!view) return;
  try {
    view.setFov(fovOf(values.focal));
    view.setRoll(values.roll);
  } catch (e) {
    log.warn(`lens: ${e}`);
  }
}

function applyTime() {
  if (!open) return;
  if (values.time === 0 && !frozen && thawUntil === 0) {
    try {
      frozen = pause();
    } catch (e) {
      values.time = 1;
      log.warn(`pause: ${e}`);
    }
  } else if (values.time === 1 && (frozen || thawUntil)) {
    frozen?.release();
    frozen = null;
    thawUntil = 0;
  }
}

function applyLook() {
  const want = (values.look === 1 || values.look === 2 ? values.look : 0) as look.LookMode;
  if (want === look.current()) return;
  look.setMode(want);
  thaw(0.9);
}

function applyAll() {
  applyLook();
  applyCamera();
  applyEffects();
  applyTime();
}

/** A frozen world takes no pose or face: let it run a moment, then hold it again (it keeps what it took). */
function thaw(seconds: number) {
  if (values.time !== 0) return;
  if (frozen) {
    frozen.release();
    frozen = null;
  }
  thawUntil = Math.max(thawUntil, clock + seconds);
}

// ---- keeping the settings ----

const STORE_KEY = "settings";

function loadSettings() {
  let kept: unknown = null;
  try {
    kept = storage.global.get(STORE_KEY);
  } catch (e) {
    log.warn(`settings: ${e}`);
  }
  if (!kept || typeof kept !== "object" || Array.isArray(kept)) return;
  const saved = (kept as { values?: unknown }).values;
  if (!saved || typeof saved !== "object") return;
  // version 1 had a third focus, Eyes, between Auto and Manual
  const old = (kept as { version?: unknown }).version === 1;
  const fm = (saved as Record<string, unknown>).focusMode;
  if (old && typeof fm === "number") (saved as Record<string, unknown>).focusMode = fm === 2 ? 1 : 0;
  for (const [id, v] of Object.entries(saved as Record<string, unknown>)) {
    const o = optionOf(id);
    if (!o || NOT_KEPT.has(id) || typeof v !== "number" || !Number.isFinite(v)) continue;
    // a value of an older version, or a list that changed since: the nearest it has now
    values[id] = step(o, v, 0);
  }
}

function saveSettings() {
  saveAt = 0;
  const out: Record<string, number> = {};
  for (const t of TABS) for (const o of t.options) if (!NOT_KEPT.has(o.id)) out[o.id] = values[o.id]!;
  try {
    storage.global.set(STORE_KEY, { version: 2, values: out });
  } catch (e) {
    log.warn(`settings: ${e}`);
  }
}

loadSettings();

// ---- screens ----

function render() {
  if (!open) return;
  const k = {};
  if (menuShown) {
    const panel = h(Panel, { tab, row, values, frozen: !!frozen || thawUntil > 0, device, keys: k });
    if (panelUi?.isMounted) panelUi.update(panel);
    else panelUi = mount(panel, { surface: "hud", region: "left", id: "photo-panel", margin: 56, hideWithGame: false });
  } else if (panelUi) {
    panelUi.unmount();
    panelUi = null;
  }
  const barKey = `${device}:${menuShown}`;
  if (barKey !== barDrawn || !barUi?.isMounted) {
    barDrawn = barKey;
    const bar = h(ControlsBar, { device, keys: k, panel: menuShown });
    if (barUi?.isMounted) barUi.update(bar);
    else barUi = mount(bar, { surface: "hud", region: "bottom-right", id: "photo-controls", margin: 40, hideWithGame: false });
  }
  if (values.dof === 1) {
    const focusKey = `${values.focusMode}`;
    if (focusKey !== focusDrawn || !focusUi?.isMounted) {
      focusDrawn = focusKey;
      const focus = h(FocusPoint, { manual: values.focusMode === 1 });
      if (focusUi?.isMounted) focusUi.update(focus);
      else focusUi = mount(focus, { surface: "hud", region: "center", id: "photo-focus", margin: 0, hideWithGame: false });
    }
  } else if (focusUi) {
    focusUi.unmount();
    focusUi = null;
  }
  if (values.grid > 0 && menuShown) {
    const guideKey = `${values.grid}:${values.aspect}:${values.border}`;
    if (guideKey !== guideDrawn || !guideUi?.isMounted) {
      guideDrawn = guideKey;
      const guide = h(Guide, { kind: values.grid, aspect: values.aspect, border: values.border });
      if (guideUi?.isMounted) guideUi.update(guide);
      else guideUi = mount(guide, { surface: "hud", region: "center", id: "photo-guide", margin: 0, hideWithGame: false });
    }
  } else if (guideUi) {
    guideUi.unmount();
    guideUi = null;
  }
}

function toast(text: string, icon?: IconName) {
  toastUi?.unmount();
  toastUi = mount(h(Toast, { text, icon }), { surface: "hud", region: "top", id: "photo-toast", margin: 48, for: 2.4, hideWithGame: false });
}

// ---- opening and closing ----

function enter() {
  const mode = gameState().mode;
  if (mode !== "play") {
    if (mode === "movie") toast("Photo Mode isn't available during cutscenes", "warning");
    return;
  }
  const cam = camera.state();
  if (!cam) return;
  try {
    view = camera.override({ attach: "world", look: "target" });
  } catch (e) {
    log.warn(`override: ${e}`);
    toast("Another mod is using the camera", "warning");
    return;
  }
  open = true;
  seed = Math.random();
  pos = { ...cam.position };
  barDrawn = focusDrawn = guideDrawn = "";
  vel.fwd = vel.side = vel.up = vel.yaw = vel.pitch = 0;
  lookFrom(pos, cam.target);
  values.focal = focalOf(cam.fov ?? 50);
  padFilter = input.pad.intercept((draft) => draft.cancel());
  hud = hideGameHud();
  tab = 0;
  row = 0;
  menuShown = true;
  waitRelease = true;
  applyAll();
  splashUi = mount(h(Splash, {}), { surface: "hud", region: "center", id: "photo-splash", margin: 0, for: 1.3, hideWithGame: false });
  render();
}

function leave() {
  shooting = false;
  open = false;
  view?.release();
  view = null;
  frozen?.release();
  frozen = null;
  thawUntil = 0;
  look.releaseAll();
  values.look = 0;
  if (saveAt > 0) saveSettings();
  hud?.release();
  hud = null;
  padFilter?.off();
  padFilter = null;
  grade?.release();
  grade = null;
  dof?.release();
  dof = null;
  panelUi?.unmount();
  barUi?.unmount();
  guideUi?.unmount();
  focusUi?.unmount();
  focusUi = null;
  toastUi?.unmount();
  if (splashUi?.isMounted) splashUi.unmount();
  panelUi = barUi = guideUi = toastUi = splashUi = null;
  flash = 0;
}

openKey.pressed.on(() => {
  if (shooting) return;
  if (open) leave();
  else enter();
});

mapLoading.on(() => {
  if (open) leave();
});

// ---- taking the photo ----

function shoot() {
  if (shooting || !view) return;
  shooting = true;
  // named with its aspect ratio: Photo Developer (tools/photo-developer.ps1) crops it to exactly that shape
  const d = new Date();
  const two = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const a = ASPECTS[values.aspect] ?? ASPECTS[0];
  gfx.screenshot({ name: `pm-${stamp}-${a.w}x${a.h}` }).then(
    (path) => {
      shooting = false;
      if (!open) return;
      if (!path) {
        toast("The photo couldn't be saved", "warning");
        return;
      }
      log.info(`photo: ${path}`);
      flash = 1;
      toast("Photo saved", "check");
    },
    (e) => {
      shooting = false;
      log.warn(`photo: ${e}`);
      if (open) toast("The photo couldn't be saved", "warning");
    },
  );
}

// ---- each frame ----

function changeValue(dir: number) {
  const opts = visibleOptions(TABS[tab], values);
  const o = opts[Math.min(row, opts.length - 1)];
  if (!o) return;
  const before = values[o.id];
  values[o.id] = step(o, before, dir);
  if (values[o.id] !== before) {
    applyAll();
    if (!NOT_KEPT.has(o.id)) saveAt = clock + 1.5;
  }
}

function resetOption() {
  const opts = visibleOptions(TABS[tab], values);
  const o = opts[Math.min(row, opts.length - 1)];
  if (!o) return;
  values[o.id] = o.def;
  applyAll();
  if (!NOT_KEPT.has(o.id)) saveAt = clock + 1.5;
}

function resetAll() {
  const keepFocal = values.focal;
  Object.assign(values, defaults());
  values.focal = keepFocal;
  applyAll();
  saveAt = clock + 1.5;
  toast("All settings reset", "arrow-left");
}

update.on(({ dt }) => {
  clock += dt;
  if (!open || !view) return;
  if (dof && dofCheckAt > 0 && clock >= dofCheckAt) {
    dofCheckAt = 0;
    const info = dof.info();
    log.info(`depth of field: ${info.state}${info.reason ? ` (${info.reason})` : ""}`);
    if (info.state === "unsupported" || info.state === "stopped") {
      toast(info.state === "unsupported" ? "Depth of field and fog don't run with this upscaler or HDR mode" : "Depth of field and fog were stopped by the renderer", "warning");
    }
  }
  const pad = input.pad.state();
  const b = pad.buttons;
  let dirty = false;

  // a moment's thaw over: hold the world again
  if (thawUntil > 0 && clock >= thawUntil) {
    thawUntil = 0;
    applyTime();
    dirty = true;
  }
  look.step(dt, pos, !frozen, thawUntil > 0 ? 3 : 1);
  if (saveAt > 0 && clock >= saveAt) saveSettings();
  // the prompts follow the controller in hand (PlayStation, Xbox or Nintendo buttons)
  if (pad.device !== "keyboard" && pad.device !== device) {
    device = pad.device;
    dirty = true;
  }

  // the buttons that opened Photo Mode are let go first
  if (waitRelease) {
    if (b.ls || b.rs || openKey.held()) {
      return;
    }
    waitRelease = false;
  }

  // menu
  if (menuShown) {
    const opts = visibleOptions(TABS[tab], values);
    if (repeating("up", b.dpadUp)) { row = (Math.min(row, opts.length - 1) - 1 + opts.length) % opts.length; dirty = true; }
    if (repeating("down", b.dpadDown)) { row = (Math.min(row, opts.length - 1) + 1) % opts.length; dirty = true; }
    if (repeating("left", b.dpadLeft)) { changeValue(-1); dirty = true; }
    if (repeating("right", b.dpadRight)) { changeValue(1); dirty = true; }
    if (pressed("prevTab", b.l)) { tab = (tab - 1 + TABS.length) % TABS.length; row = 0; dirty = true; }
    if (pressed("nextTab", b.r)) { tab = (tab + 1) % TABS.length; row = 0; dirty = true; }
    const resetDown = b.y;
    if (resetDown) {
      resetHeld += dt;
      if (resetHeld >= 0.9 && resetHeld - dt < 0.9) { resetAll(); dirty = true; }
    } else {
      if (resetHeld > 0 && resetHeld < 0.9) { resetOption(); dirty = true; }
      resetHeld = 0;
    }
  }
  if (pressed("menu", b.x)) { menuShown = !menuShown; dirty = true; }
  if (pressed("shoot", b.a)) {
    shoot();
    return;
  }
  if (pressed("exit", b.b)) {
    leave();
    return;
  }

  // the camera: the left stick moves it along the view, the right stick turns it, ZL and ZR lower and
  // raise it; long lenses turn slower, as a heavy lens does
  const sp = SPEED[values.speed - 1] ?? 1;
  const zoomSlow = Math.min(1, values.focal <= 35 ? 1 : 35 / values.focal + 0.15);
  const ls = shaped(pad.left), rs = shaped(pad.right);
  const vertical = (b.zr ? 1 : 0) - (b.zl ? 1 : 0);
  const step = Math.min(dt, 0.1); // a hitch does not throw the camera
  const em = easeShare(step, EASE_MOVE), et = easeShare(step, EASE_TURN);
  vel.fwd += (ls.y - vel.fwd) * em;
  vel.side += (ls.x - vel.side) * em;
  vel.up += (vertical - vel.up) * em;
  vel.yaw += (rs.x - vel.yaw) * et;
  vel.pitch += (rs.y - vel.pitch) * et;
  // (a speed eased to almost nothing is nothing, so the camera comes fully to rest)
  for (const k of ["fwd", "side", "up", "yaw", "pitch"] as const) if (Math.abs(vel[k]) < 1e-4) vel[k] = 0;
  const lx = vel.side, ly = vel.fwd;
  yaw -= (vel.yaw * TURN_X * step * sp) * zoomSlow * DEG;
  pitch += (vel.pitch * TURN_Y * step * sp) * zoomSlow * DEG;
  pitch = Math.max(-88 * DEG, Math.min(88 * DEG, pitch));
  const f = forward();
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const stepM = MOVE * sp * step;
  pos = {
    x: pos.x + (f.x * ly + rx * lx) * stepM,
    y: pos.y + (f.y * ly + vel.up) * stepM,
    z: pos.z + (f.z * ly + rz * lx) * stepM,
  };
  view.setPosition(pos);
  view.setTarget({ x: pos.x + f.x, y: pos.y + f.y, z: pos.z + f.z });

  // the shutter's flash
  if (grade && flash > 0) {
    flash = Math.max(0, flash - dt * 3.2);
    try {
      grade.set({ flash });
    } catch {
      // (the next frame tries again)
    }
  }

  if (dirty) render();
});
