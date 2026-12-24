// Holding a cutscene still, and its lens: Longshot refuses a mod's pause in one, and keeps its field of view over a
// mod's camera's. Both are done by an optional add-on, Cutscene Freeze (a mod of its own), which needs unsafe
// permissions Photo Mode does not. Without it a cutscene plays on, with its own lens.

import { load, running } from "longshot/mods";

const ADD_ON = "photomode/cutscene-freeze";
const AFTER = 0.1; // seconds first, for the game's text boxes to be hidden: a held game draws them as they are
const AGAIN = 0.25; // seconds between asks: the add-on lets go after one without

type AddOn = { hold(): boolean; letGo(): void; lens(degrees: number): boolean; gameLens(): number };

let addOn: Awaited<ReturnType<typeof load<AddOn>>> = null;

/** One cutscene held still, until it is released. */
export interface Hold { release(): void }

let now: { left: number; failed: () => void } | null = null;

/** Looks for the add-on, for the next time a cutscene is to be held. */
export function find() {
  load<AddOn>(ADD_ON).then((m) => { addOn = m; }, () => { addOn = null; });
}

export function available(): boolean {
  return addOn !== null && running(ADD_ON);
}

/** Holds the cutscene still. `failed` is called when the game does not take it. */
export function hold(failed: () => void): Hold {
  const mine = { left: AFTER, failed };
  now = mine;
  return {
    release() {
      if (now !== mine) return;
      now = null;
      addOn?.letGo().catch(() => { /* gone: it lets go by itself */ });
    },
  };
}

let fov = 0; // the lens asked for, degrees; 0: the cutscene's own
let fovLeft = 0; // seconds until it is asked for again

/** The cutscene's vertical field of view, in degrees; 0 gives it its own back. */
export function lens(degrees: number) {
  if (degrees === fov) return;
  fov = degrees;
  fovLeft = AGAIN;
  addOn?.lens(degrees).catch(() => { /* gone: the lens is the game's again */ });
}

/** The cutscene's own vertical field of view, in degrees, or null when it is not known. */
export async function gameLens(): Promise<number | null> {
  try {
    const degrees = available() ? await addOn!.gameLens() : 0;
    return degrees >= 1 && degrees < 179 ? degrees : null;
  } catch {
    return null;
  }
}

/** Each frame. */
export function step(dt: number) {
  if (fov > 0 && (fovLeft -= dt) <= 0) {
    fovLeft = AGAIN;
    addOn?.lens(fov).catch(() => { /* gone */ });
  }
  if (!now) return;
  now.left -= dt;
  if (now.left > 0) return;
  now.left = AGAIN;
  const mine = now;
  const fail = () => {
    if (now !== mine) return;
    now = null;
    mine.failed();
  };
  if (!addOn) return fail();
  addOn.hold().then((ok) => { if (!ok) fail(); }, fail);
}
