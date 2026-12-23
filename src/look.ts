// Look at Camera: those close to the camera look into the lens, gently, as in a console photo mode. Head & Eyes turns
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
  Chain, DEG, ID, T, apply, axisAngle, cross, dot, fromAngles, learnRig, mul, nearestAxis, norm, placement, same, saneHead, sub,
  toAngles, toWorld, turnBetween, type M3, type Rig,
} from "./skeleton.ts";

export type LookMode = 0 | 1 | 2; // off, head and eyes, eyes only

const HEAD_SIDE = 60; // the most a head turns sideways from the body, degrees
const HEAD_UP = 30; // and up or down
const EYE_SIDE = 24; // the most the eyes turn sideways in the head
const EYE_UP = 14; // and up or down
const NEAR = 2; // metres from the camera
const STAYS = 0.5; // and how much farther one already looking may go before looking away
const TALL = 1.8; // metres, a person
const MAX_ACTORS = 8;
const READS_A_FRAME = 1; // each skeleton read costs the game time, so they take turns; the heads turn every frame
const FASTEST = 300; // the most a head turns, degrees a second
const WROTE = 8; // turns set, remembered: a read may give back one of some frames ago

/** A bone this mod turns: its own turn in its parent and in the model, as last read from the game's animation and as
 *  followed smoothly from there, and the turns set on it. */
interface Posed { anim: M3 | null; world: M3 | null; animNow: M3 | null; worldNow: M3 | null; wrote: M3[] }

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
  head: Vec3 | null; // where the head is in the model
  readAt: number; // when the skeleton was last read
  left: number; // seconds until what that read found is reached: as long as a read's turn takes to come round
  turned: M3 | null; // how far the head is turned from the game's way, in the model
  seenFrom: Vec3 | null; // the camera when last turned
  leaving: boolean; // no longer near the camera: turning back before it is let go
}

let mode: LookMode = 0;
let lookers: Looker[] = [];
let findAt = 0;
let clock = 0;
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

/** How far the camera is from someone's body: they stand at their feet, the camera is often as high as their face. */
function distance(eye: Vec3, feet: Vec3): number {
  const up = eye.y - Math.max(feet.y, Math.min(feet.y + TALL, eye.y));
  return Math.hypot(eye.x - feet.x, up, eye.z - feet.z);
}

/** The people within `reach` of the camera. */
function around(eye: Vec3, reach: number): ActorInfo[] {
  try {
    return actors.list({ near: { position: eye, within: reach + TALL }, nearest: true, limit: 40 })
      .filter((a) => a.position && a.visible !== false && distance(eye, a.position) <= reach && isPerson(a));
  } catch (e) {
    log.warn(`look: ${e}`);
    return [];
  }
}

/** Whether the camera came near someone who does not look yet. (A frozen world has to run for them to.) */
export function wants(eye: Vec3): boolean {
  if (mode === 0 || lookers.length >= MAX_ACTORS) return false;
  return around(eye, NEAR).some((a) => !lookers.some((l) => l.info.key === a.key));
}

function find(eye: Vec3) {
  const found = around(eye, NEAR + STAYS);
  const byKey = new Map(lookers.map((l) => [l.info.key, l]));
  const next: Looker[] = [];
  for (const a of found) {
    if (next.length >= MAX_ACTORS) break;
    const was = byKey.get(a.key);
    if (!was && distance(eye, a.position!) > NEAR) continue;
    if (was) { was.info = a; was.leaving = false; next.push(was); byKey.delete(a.key); continue; }
    next.push({ info: a, rig: null, face: null, up: null, eyeFace: [], bones: new Map(), amount: 0, mode, posed: false, head: null, readAt: -1, left: 0, turned: null, seenFrom: null, leaving: false });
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
  if (!p) { p = { anim: null, world: null, animNow: null, worldNow: null, wrote: [] }; l.bones.set(index, p); }
  if (p.anim && p.wrote.some((w) => same(read, w))) return p.anim;
  if (p.anim && same(read, p.anim)) return p.anim;
  p.anim = read;
  return read;
}

/** Part of the way from one turn to another, `most` degrees at most. */
function toward(from: M3 | null, to: M3, share: number, most = 360): M3 {
  if (!from) return to;
  const d = mul(T(from), to);
  const angle = Math.acos(Math.max(-1, Math.min(1, (d[0]! + d[4]! + d[8]! - 1) / 2)));
  const k = { x: d[7]! - d[5]!, y: d[2]! - d[6]!, z: d[3]! - d[1]! };
  const len = Math.hypot(k.x, k.y, k.z);
  if (angle < 1e-4 || len < 1e-5) return to;
  return mul(from, axisAngle({ x: k.x / len, y: k.y / len, z: k.z / len }, Math.min(angle * share, most * DEG)));
}

/** Reads the skeleton: how the game's animation has the head and the eyes now. */
function readBones(l: Looker, since: number) {
  const bones: readonly BoneState[] | null = actors.pose(l.info.actor);
  if (!bones || !bones.length) return; // read next time
  if (!l.rig || l.rig.count !== bones.length) {
    l.rig = learnRig(bones);
    l.face = l.up = null;
    l.eyeFace = [];
    l.bones.clear();
    if (l.rig.head === null) log.info(`look: ${l.info.file || l.info.type} has no head bone`);
  }
  const rig = l.rig;
  if (rig.head === null) return;
  const ours = [rig.head, ...rig.eyes];
  const chain = new Chain(bones, rig, (i, read) => (ours.includes(i) ? own(l, i, read) : read));
  for (const i of ours) {
    chain.solve(i);
    const p = l.bones.get(i);
    const w = chain.world.get(i)!;
    if (!p || (p.world && same(p.world, w))) continue; // (one standing still needs nothing done)
    p.world = w;
    l.left = Math.min(0.25, Math.max(1 / 60, since));
  }
  l.head = chain.pos.get(rig.head)!;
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
    l.eyeFace = rig.eyes.map((i) => nearestAxis(chain.world.get(i)!, faceModel));
  }
}

/** Turns the head and the eyes: from the last read, so it costs little and is done every frame. */
function aim(l: Looker, eye: Vec3, e: number, m: LookMode, dt: number) {
  const a: Actor = l.info.actor;
  const rig = l.rig;
  if (!rig || rig.head === null || !l.head || !l.face || !l.up) return;
  // nothing changed since it was last turned: the pose set stands
  const s = l.seenFrom;
  if (e === 1 && l.posed && l.mode === m && l.left <= 0 && s && Math.hypot(eye.x - s.x, eye.y - s.y, eye.z - s.z) < 0.001) return;
  const share = l.left > dt ? dt / l.left : 1;
  l.left -= dt;
  for (const p of l.bones.values()) {
    if (p.anim) p.animNow = toward(p.animNow, p.anim, share);
    if (p.world) p.worldNow = toward(p.worldNow, p.world, share);
  }
  const W = l.bones.get(rig.head)?.worldNow;
  if (!W) return;

  // the camera from the head, in the model's space
  const place = placement(a);
  if (!place) return;
  const hp = l.head;
  const head = saneHead(place, hp) ? toWorld(place, hp) : { x: place.at.x, y: place.at.y + 1.5, z: place.at.z };
  const t = norm(apply(T(place.R), sub(eye, head)));

  // the head: toward the camera, held to what a neck turns from the body, less the further behind the camera is
  let Q: M3 = ID, asked: M3 = ID;
  const sideAll = Math.atan2(t.x, t.z) / DEG;
  const behind = Math.abs(sideAll) > 110 ? Math.max(0, 1 - (Math.abs(sideAll) - 110) / 50) : 1;
  if (m === 1) {
    const side = Math.max(-HEAD_SIDE, Math.min(HEAD_SIDE, sideAll)) * DEG;
    const up = Math.max(-HEAD_UP, Math.min(HEAD_UP, Math.asin(Math.max(-1, Math.min(1, t.y))) / DEG)) * DEG;
    const want = { x: Math.sin(side) * Math.cos(up), y: Math.sin(up), z: Math.cos(side) * Math.cos(up) };
    Q = turnBetween(norm(apply(W, l.face)), want, e * behind);
    asked = Q;
    // (the camera passing behind asks for the other side at once)
    Q = l.turned = toward(l.turned ?? ID, Q, 1, FASTEST * dt);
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
    const We = l.bones.get(i)?.worldNow;
    if (!We) return;
    const now = norm(apply(Q, apply(We, axis)));
    const Qe = turnBetween(now, eyeWant, e * behind * eyesFront);
    // the eye's new rotation in its parent (itself turned with the head): its own turn times We^T Q^T Qe Q We
    const De = mul(mul(mul(mul(T(We), T(Q)), Qe), Q), We);
    pose.push({ index: i, rotation: toAngles(mul(l.bones.get(i)?.animNow ?? ID, De)), mode: "set" });
  });
  if (m === 1) {
    const D = mul(mul(T(W), Q), W);
    pose.push({ index: rig.head, rotation: toAngles(mul(l.bones.get(rig.head)?.animNow ?? ID, D)), mode: "set" });
  }
  if (!pose.length) return;
  if (actors.setPose(a, pose)) {
    // a bone this aim leaves out is the game's again: forget what was set on it
    for (const [i, p] of l.bones) if (!pose.some((b) => b.index === i)) p.wrote = [];
    for (const b of pose) {
      const p = l.bones.get(b.index);
      if (!p) continue;
      p.wrote.push(fromAngles(b.rotation.yaw, b.rotation.pitch, b.rotation.roll));
      if (p.wrote.length > WROTE) p.wrote.shift();
    }
    l.posed = true;
    l.seenFrom = same(Q, asked) ? { ...eye } : null;
    l.mode = m;
  }
}

function letGo(l: Looker) {
  if (!l.posed) return;
  try { actors.clearPose(l.info.actor); } catch { /* gone */ }
  l.posed = false;
  l.turned = l.seenFrom = null;
  for (const p of l.bones.values()) p.wrote = [];
}

function attempt(l: Looker, what: () => void) {
  try {
    what();
  } catch (err) {
    log.warn(`look: ${l.info.file || l.info.type}: ${err}`);
    if (l.rig) l.rig.head = null;
    letGo(l);
  }
}

/** Each frame: heads and eyes ease toward the camera, or back. Only while the game runs (a held game takes no pose).
 *  `speed`: the share of the way a second. */
export function step(dt: number, eye: Vec3, running: boolean, speed: number) {
  clock += dt;
  if (!running) return;
  if (mode !== 0 && clock >= findAt) {
    findAt = clock + 0.4;
    find(eye);
  }
  // read in turn, one a frame: first those not read yet, then the one read longest ago
  const due = [...lookers].filter((l) => l.rig?.head !== null).sort((x, y) => x.readAt - y.readAt).slice(0, READS_A_FRAME);
  for (const l of due) {
    const since = clock - l.readAt;
    l.readAt = clock;
    attempt(l, () => readBones(l, since));
  }
  for (const l of lookers) {
    // a change of kind: ease out what it was doing, then in the new one
    const goal = mode !== 0 && !l.leaving && (l.mode === mode || !l.posed) ? 1 : 0;
    // (one not read yet waits, so its turn starts from where the head is)
    if (goal === 1 && !l.head) continue;
    l.amount = goal >= l.amount ? Math.min(1, l.amount + dt * speed) : Math.max(0, l.amount - dt * speed);
    if (l.amount <= 0) {
      letGo(l);
      if (mode !== 0) l.mode = mode;
      continue;
    }
    const m = goal === 1 ? mode : l.mode;
    if (m !== 0) attempt(l, () => aim(l, eye, l.amount * l.amount * (3 - 2 * l.amount), m, dt));
  }
  lookers = lookers.filter((l) => l.amount > 0 || l.posed || (mode !== 0 && !l.leaving));
}

/** Whether any head or eye is turned, or turning. */
export function busy(): boolean { return lookers.some((l) => l.amount > 0 || l.posed); }

/** Everyone's head and eyes back to the game's. */
export function releaseAll() {
  for (const l of lookers) letGo(l);
  lookers = [];
  mode = 0;
}
