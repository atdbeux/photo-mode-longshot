// Look at Camera: everyone near the camera looks into the lens, gently, as in a console photo mode. Head & Eyes turns
// the head as far as a neck turns and lets the eyes find the lens the rest of the way; Eyes Only keeps the head as the
// game has it and moves only the eyes, for a glance. Nothing else of the characters changes.
//
// Heads and eyes are aimed, not just turned: the skeleton is read (skeleton.ts), where the face and each eye look
// worked out, and the bones set to the game's own turn plus the one that brings them round to the camera. So it does
// not matter which way a model's bones are built, nor what the head was doing. The game takes a pose only while it
// runs, and keeps it on screen once held.

import type { Actor, ActorInfo, BoneState, Vec3 } from "longshot";
import actors from "longshot/actors";
import log from "longshot/log";
import {
  Chain, DEG, ID, T, apply, cross, dot, fromAngles, learnRig, mul, nearestAxis, norm, placement, same, saneHead, sub,
  toAngles, toWorld, turnBetween, type M3, type Rig,
} from "./skeleton.ts";

export type LookMode = 0 | 1 | 2; // off, head and eyes, eyes only

const HEAD_SIDE = 60; // the most a head turns sideways from the body, degrees
const HEAD_UP = 30; // and up or down
const EYE_SIDE = 24; // the most the eyes turn sideways in the head
const EYE_UP = 14; // and up or down
const NEAR = 18; // metres from the camera
const MAX_ACTORS = 12;
const AIMS_A_FRAME = 1; // one skeleton read and pose a frame at most: each read costs the game time

interface Posed { anim: M3 | null; wrote: M3 | null } // a bone's own turn as the game's animation last had it, and ours

interface Looker {
  info: ActorInfo;
  rig: Rig | null;
  face: Vec3 | null; // the way the face looks, in the head bone's own axes
  up: Vec3 | null; // the head's up, in its own axes
  eyeFace: Vec3[]; // each eye's way, in its own axes
  bones: Map<number, Posed>;
  amount: number; // 0 as the game has them, 1 at the camera
  mode: LookMode; // what it was last aimed with
  posed: boolean;
  aimAt: number;
  aimedFrom: Vec3 | null;
  leaving: boolean; // no longer near the camera: turning back before it is let go
}

let mode: LookMode = 0;
let lookers: Looker[] = [];
let findAt = 0;
let clock = 0;
let turn = 0;
const people = new Map<string, boolean>(); // whether each actor seen is a character, by key

export function current(): LookMode { return mode; }
export function setMode(v: LookMode) {
  if (v === mode) return;
  // a change of kind eases out the old look first, then in the new one
  if (mode !== 0 && v !== 0) for (const l of lookers) l.amount = Math.min(l.amount, 0.35);
  mode = v;
  findAt = 0;
}

function isPerson(a: ActorInfo): boolean {
  if (a.type === "Player" || a.type === "NpcCommon") return true;
  const known = people.get(a.key);
  if (known !== undefined) return known;
  let yes = false;
  try { yes = (actors.faceNames(a.actor)?.length ?? 0) > 0; } catch { yes = false; }
  if (people.size > 512) people.clear();
  people.set(a.key, yes);
  return yes;
}

function find(eye: Vec3) {
  let found: readonly ActorInfo[] = [];
  try { found = actors.list({ near: { position: eye, within: NEAR }, nearest: true, limit: 40 }); } catch (e) { log.warn(`look: ${e}`); }
  const byKey = new Map(lookers.map((l) => [l.info.key, l]));
  const next: Looker[] = [];
  for (const a of found) {
    if (next.length >= MAX_ACTORS) break;
    if (!a.position || a.visible === false || !isPerson(a)) continue;
    const was = byKey.get(a.key);
    if (was) { was.info = a; was.leaving = false; next.push(was); byKey.delete(a.key); continue; }
    next.push({ info: a, rig: null, face: null, up: null, eyeFace: [], bones: new Map(), amount: 0, mode, posed: false, aimAt: 0, aimedFrom: null, leaving: false });
  }
  // one gone from near the camera turns back to the game's way before it is let go
  for (const l of byKey.values()) {
    if (l.posed && actors.alive(l.info.actor) && next.length < MAX_ACTORS + 4) { l.amount = Math.min(l.amount, 0.999); next.push(l); l.leaving = true; }
    else letGo(l);
  }
  lookers = next;
}

/** The game's own turn of a bone this mod sets: a read that gives back what was set means the game's last still stands. */
function own(l: Looker, index: number, read: M3): M3 {
  let p = l.bones.get(index);
  if (!p) { p = { anim: null, wrote: null }; l.bones.set(index, p); }
  if (p.wrote && p.anim && same(read, p.wrote)) return p.anim;
  p.anim = read;
  return read;
}

function aim(l: Looker, eye: Vec3, e: number, m: LookMode) {
  const a: Actor = l.info.actor;
  const bones: readonly BoneState[] | null = actors.pose(a);
  if (!bones || !bones.length) return; // read next frame
  if (!l.rig || l.rig.count !== bones.length) {
    l.rig = learnRig(bones);
    l.face = l.up = null;
    l.eyeFace = [];
    l.bones.clear();
    if (l.rig.head === null) log.info(`look: ${l.info.file || l.info.type} has no head bone`);
  }
  const rig = l.rig;
  if (rig.head === null) return;
  const posedIdx = new Set<number>([rig.head, ...rig.eyes]);
  const chain = new Chain(bones, rig, (i, read) => (posedIdx.has(i) ? own(l, i, read) : read));
  chain.solve(rig.head);
  const W = chain.world.get(rig.head)!;

  // the face's way and the head's up, once: the head axes nearest the body's forward (+z) and up (+y) as it stands
  if (!l.face || !l.up) {
    l.face = nearestAxis(W, { x: 0, y: 0, z: 1 });
    const f = l.face;
    // up: the nearest of the two other axes
    const others = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }].filter((v) => Math.abs(dot(v, f)) < 0.5);
    let best = others[0]!, bestDot = 0;
    for (const v of others) { const d = dot(apply(W, v), { x: 0, y: 1, z: 0 }); if (Math.abs(d) > Math.abs(bestDot)) { bestDot = d; best = v; } }
    l.up = bestDot >= 0 ? best : { x: -best.x, y: -best.y, z: -best.z };
    const faceModel = apply(W, f);
    l.eyeFace = rig.eyes.map((i) => { chain.solve(i); return nearestAxis(chain.world.get(i)!, faceModel); });
  }

  // the camera from the head, in the model's space
  const place = placement(a);
  if (!place) return;
  const hp = chain.pos.get(rig.head)!;
  const head = saneHead(place, hp) ? toWorld(place, hp) : { x: place.at.x, y: place.at.y + 1.5, z: place.at.z };
  const t = norm(apply(T(place.R), sub(eye, head)));

  // the head: toward the camera, held to what a neck turns from the body, less the further behind the camera is
  let Q: M3 = ID;
  const sideAll = Math.atan2(t.x, t.z) / DEG;
  const behind = Math.abs(sideAll) > 110 ? Math.max(0, 1 - (Math.abs(sideAll) - 110) / 50) : 1;
  if (m === 1) {
    const side = Math.max(-HEAD_SIDE, Math.min(HEAD_SIDE, sideAll)) * DEG;
    const up = Math.max(-HEAD_UP, Math.min(HEAD_UP, Math.asin(Math.max(-1, Math.min(1, t.y))) / DEG)) * DEG;
    const want = { x: Math.sin(side) * Math.cos(up), y: Math.sin(up), z: Math.cos(side) * Math.cos(up) };
    Q = turnBetween(norm(apply(W, l.face)), want, e * behind);
  }

  // the eyes: the rest of the way, from where the head looks now, held to what eyes turn
  const pose: { index: number; rotation: { yaw: number; pitch: number; roll: number }; mode: "set" }[] = [];
  const f2 = norm(apply(Q, apply(W, l.face)));
  const u2 = norm(apply(Q, apply(W, l.up)));
  const s2 = cross(u2, f2);
  const eSide = Math.max(-EYE_SIDE, Math.min(EYE_SIDE, Math.atan2(dot(t, s2), dot(t, f2)) / DEG)) * DEG;
  const eUp = Math.max(-EYE_UP, Math.min(EYE_UP, Math.asin(Math.max(-1, Math.min(1, dot(t, u2)))) / DEG)) * DEG;
  const eyeWant = norm({
    x: f2.x * Math.cos(eUp) * Math.cos(eSide) + s2.x * Math.cos(eUp) * Math.sin(eSide) + u2.x * Math.sin(eUp),
    y: f2.y * Math.cos(eUp) * Math.cos(eSide) + s2.y * Math.cos(eUp) * Math.sin(eSide) + u2.y * Math.sin(eUp),
    z: f2.z * Math.cos(eUp) * Math.cos(eSide) + s2.z * Math.cos(eUp) * Math.sin(eSide) + u2.z * Math.sin(eUp),
  });
  // the eyes trust the turn only when the camera is in front of the face
  const eyesFront = dot(t, f2) > 0.2 ? 1 : 0;
  rig.eyes.forEach((i, k) => {
    const axis = l.eyeFace[k];
    if (!axis) return;
    chain.solve(i);
    const We = chain.world.get(i)!;
    const now = norm(apply(Q, apply(We, axis)));
    const Qe = turnBetween(now, eyeWant, e * behind * eyesFront);
    // the eye's new rotation in its parent (itself turned with the head): its own turn times We^T Q^T Qe Q We
    const De = mul(mul(mul(mul(T(We), T(Q)), Qe), Q), We);
    pose.push({ index: i, rotation: toAngles(mul(l.bones.get(i)?.anim ?? ID, De)), mode: "set" });
  });
  if (m === 1) {
    const D = mul(mul(T(W), Q), W);
    pose.push({ index: rig.head, rotation: toAngles(mul(l.bones.get(rig.head)?.anim ?? ID, D)), mode: "set" });
  }
  if (!pose.length) return;
  if (actors.setPose(a, pose)) {
    // a bone this aim leaves out is the game's again: forget what was set on it
    for (const p of l.bones.values()) p.wrote = null;
    for (const b of pose) {
      const p = l.bones.get(b.index);
      if (p) p.wrote = fromAngles(b.rotation.yaw, b.rotation.pitch, b.rotation.roll);
    }
    l.posed = true;
    l.mode = m;
  }
}

function letGo(l: Looker) {
  if (!l.posed) return;
  try { actors.clearPose(l.info.actor); } catch { /* gone */ }
  l.posed = false;
  for (const p of l.bones.values()) p.wrote = null;
}

/** Each frame: heads and eyes ease toward the camera, or back. Only while the game runs (a held game takes no pose).
 *  `speed`: the share of the way a second. */
export function step(dt: number, eye: Vec3, running: boolean, speed: number) {
  clock += dt;
  if (!running) return;
  if (mode !== 0 && clock >= findAt) {
    findAt = clock + 1;
    find(eye);
  }
  // a few a frame, in turn: one turning, or the camera moved, comes first; one settled is looked at again now and
  // then (the pose set stands meanwhile), as its body moves under it
  const n = lookers.length;
  let aims = 0;
  turn = n ? (turn + 1) % n : 0;
  for (let j = 0; j < n; j++) {
    const l = lookers[(turn + j) % n]!;
    const leaving = l.leaving;
    // a change of kind: ease out what it was doing, then in the new one
    const goal = mode !== 0 && !leaving && (l.mode === mode || !l.posed) ? 1 : 0;
    const was = l.amount;
    l.amount = goal > l.amount ? Math.min(1, l.amount + dt * speed) : Math.max(0, l.amount - dt * speed);
    if (l.amount <= 0) {
      letGo(l);
      if (mode !== 0) l.mode = mode;
      continue;
    }
    const moved = !l.aimedFrom || Math.hypot(eye.x - l.aimedFrom.x, eye.y - l.aimedFrom.y, eye.z - l.aimedFrom.z) > 0.03;
    if (aims >= AIMS_A_FRAME) continue;
    // settled: looked at again now and then; the camera moving: at most ten times a second, which a head's ease
    // hides (every frame would read the skeleton every frame)
    if (was === l.amount && clock < l.aimAt && (!moved || clock < l.aimAt - 0.25)) continue;
    aims++;
    l.aimAt = clock + 0.35;
    l.aimedFrom = { ...eye };
    const m = goal === 1 ? mode : l.mode;
    if (m === 0) continue;
    try {
      aim(l, eye, l.amount * l.amount * (3 - 2 * l.amount), m);
    } catch (err) {
      log.warn(`look: ${l.info.file || l.info.type}: ${err}`);
      if (l.rig) l.rig.head = null;
      letGo(l);
    }
  }
  lookers = lookers.filter((l) => l.amount > 0 || (mode !== 0 && !l.leaving));
}

/** Whether any head or eye is turned, or turning. */
export function busy(): boolean { return lookers.some((l) => l.amount > 0 || l.posed); }

/** Everyone's head and eyes back to the game's. */
export function releaseAll() {
  for (const l of lookers) letGo(l);
  lookers = [];
  mode = 0;
}
