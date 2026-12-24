// Cutscene Freeze: holds a cutscene still for Photo Mode, and changes its lens (below). Longshot's game.pause() is refused in a cutscene, so this
// asks the game's own pause manager for "ClickPause", a pause type of the game's: it stops the characters, the event
// and the sound, and keeps the camera running and the world drawn.
//
// The game stays paused until it is told otherwise, so a pause must never be left behind. Photo Mode has to ask again
// all the time (hold), and when it stops asking, for any reason, the game is let go. And a mod that is being stopped
// can call nothing any more: a hold is noted in the storage, and let go when the add-on starts again in the same game.

import { mapLoading, state, update } from "longshot/game";
import { call, captures, publish } from "longshot/hooks";
import log from "longshot/log";
import { caller } from "longshot/mods";
import { global } from "longshot/storage";
import { gameStarted } from "longshot/time";

const PHOTO_MODE = "photomode/longshot";
const CLICK_PAUSE = 0xfbad2d6a; // the hash of "ClickPause" (MurmurHash3), as the game names the type
const DEBUG_PAUSE = 0x2d67e2da; // and of "DebugPause", the one Longshot's own game.pause() takes
const LEASE = 1; // seconds a hold lasts unless asked again

// Longshot takes a map whose Link stood still for 90 seconds for the title screen, and drops what mods keep with the
// save, unless it sees a pause it knows; once seen, that lasts 2 seconds. ClickPause is not one of them, DebugPause is,
// but it stops the camera too. So in a long hold DebugPause is laid over ClickPause for a single frame, again and
// again: the cutscene is never let go, and the camera misses one frame.
const SIGN_FROM = 60; // seconds held
const SIGN_EVERY = 1; // seconds

let clock = 0;
let until = 0; // when the hold ends, unless asked again
let held = false;
let heldFor = 0;
let signAt = 0; // the next sign, in seconds held
let signed = false; // DebugPause is laid over the hold, this frame
let broken = false; // the game could not be asked: not tried again

// what was held when the add-on was stopped, earlier in this game
const left = (key: string) => global.get(key) === gameStarted();
let leftover = [left("held") ? CLICK_PAUSE : 0, left("sign") ? DEBUG_PAUSE : 0].filter((type) => type !== 0);

function request() {
  held = true;
  heldFor = 0;
  signAt = SIGN_FROM;
  global.set("held", gameStarted());
  call("pauseRequest", { type: CLICK_PAUSE }).catch((e) => {
    held = false;
    broken = true;
    log.warn(`the cutscene could not be held: ${e}`);
  });
}

function release() {
  held = false;
  call("pauseRelease", { type: CLICK_PAUSE }).then(() => {
    if (!held) global.set("held", 0);
  }, (e) => log.warn(`the cutscene could not be let go: ${e}`));
}

function sign() {
  signed = true;
  global.set("sign", gameStarted());
  call("pauseRequest", { type: DEBUG_PAUSE }).catch((e) => log.warn(`the long hold could not be shown: ${e}`));
}

function unsign() {
  signed = false;
  call("pauseRelease", { type: DEBUG_PAUSE }).then(() => {
    if (!signed) global.set("sign", 0);
  }, (e) => log.warn(`the long hold's sign could not be taken back: ${e}`));
}

/** Holds the cutscene still for the next second; ask again before it ends. False when it cannot be held. */
export function hold(): boolean {
  if (caller() !== PHOTO_MODE || broken) return false;
  if (!held && state().mode !== "movie") return false;
  until = clock + LEASE;
  return true;
}

/** Lets the cutscene go on. */
export function letGo(): void {
  if (caller() === PHOTO_MODE) until = 0;
}

// ---- the lens (rules.toml) ----

const RAD = Math.PI / 180;
let lensUntil = 0; // when Photo Mode's lens ends, unless asked again
let lensNow = 0; // its vertical angle in degrees; 0: the game's own
let gameAngle = 0; // the game's, in radians, as last seen

function setLens(degrees: number) {
  if (degrees === lensNow) return;
  lensNow = degrees;
  publish({ angle: degrees * RAD, below: degrees > 0 ? Math.PI : 0 });
}

/** The cutscene's vertical field of view, in degrees, for the next second; ask again before it ends. 0: the game's. */
export function lens(degrees: number): boolean {
  if (caller() !== PHOTO_MODE) return false;
  if (!(degrees >= 5 && degrees <= 140) || (!held && state().mode !== "movie")) {
    setLens(0);
    return degrees === 0;
  }
  lensUntil = clock + LEASE;
  setLens(degrees);
  return true;
}

/** The game's own vertical field of view now, in degrees; 0 when it was not seen. */
export function gameLens(): number {
  return gameAngle / RAD;
}

mapLoading.on(() => {
  until = 0;
  setLens(0);
});

update.on(({ dt }) => {
  if (leftover.length) {
    for (const type of leftover) {
      call("pauseRelease", { type }).catch((e) => log.warn(`an earlier hold could not be let go: ${e}`));
    }
    leftover = [];
    global.set("held", 0);
    global.set("sign", 0);
    return;
  }
  clock += Math.min(dt, 0.1); // (a hitch does not end a hold)
  gameAngle = captures("gameLens").last?.values[0] ?? gameAngle;
  if (lensNow > 0 && clock >= lensUntil) setLens(0);
  const want = clock < until && !broken;
  if (signed) unsign();
  if (held) {
    heldFor += dt;
    if (!want) release();
    else if (heldFor >= signAt) {
      signAt = heldFor + SIGN_EVERY;
      sign();
    }
  } else if (want) request();
});
