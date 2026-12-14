// A character's head and eyes, read from its skeleton: where they are in the world and which way they look. Shared by
// Look at Camera (which turns them) and Focus on Eyes (which focuses on them).
//
// Each bone's rotation comes in its parent's space as the game's own yaw, pitch and roll; the game builds the matrix
// as R = Ry(yaw) Rx(-pitch) Rz(roll), its columns the bone's axes (game-core actors.rs rotation_from_angles). Only the
// bones from the root down to the head and the eyes are worked out, never the whole skeleton.

import type { Actor, BoneState, Vec3 } from "longshot";
import actors from "longshot/actors";

export const DEG = Math.PI / 180;

export type M3 = number[]; // a 3x3 by rows, its columns the axes (the game's form)

export const ID: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function fromAngles(yaw: number, pitch: number, roll: number): M3 {
  const sy = Math.sin(yaw * DEG), cy = Math.cos(yaw * DEG);
  const sp = Math.sin(pitch * DEG), cp = Math.cos(pitch * DEG);
  const sr = Math.sin(roll * DEG), cr = Math.cos(roll * DEG);
  return [
    cy * cr - sy * sp * sr, -cy * sr - sy * sp * cr, sy * cp,
    cp * sr, cp * cr, sp,
    -sy * cr - cy * sp * sr, sy * sr - cy * sp * cr, cy * cp,
  ];
}

export function toAngles(m: M3): { yaw: number; pitch: number; roll: number } {
  const pitch = Math.asin(Math.max(-1, Math.min(1, m[5]!)));
  return { yaw: Math.atan2(m[2]!, m[8]!) / DEG, pitch: pitch / DEG, roll: Math.atan2(m[3]!, m[4]!) / DEG };
}

export function mul(a: M3, b: M3): M3 {
  const o: M3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
  }
  return o;
}

export const T = (m: M3): M3 => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!];
export const apply = (m: M3, v: Vec3): Vec3 => ({
  x: m[0]! * v.x + m[1]! * v.y + m[2]! * v.z,
  y: m[3]! * v.x + m[4]! * v.y + m[5]! * v.z,
  z: m[6]! * v.x + m[7]! * v.y + m[8]! * v.z,
});
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const norm = (v: Vec3): Vec3 => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
export const same = (a: M3, b: M3) => a.every((v, i) => Math.abs(v - b[i]!) < 0.01);

/** The rotation by `angle` (radians) about the unit axis `k`. */
export function axisAngle(k: Vec3, angle: number): M3 {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    t * k.x * k.x + c, t * k.x * k.y - s * k.z, t * k.x * k.z + s * k.y,
    t * k.x * k.y + s * k.z, t * k.y * k.y + c, t * k.y * k.z - s * k.x,
    t * k.x * k.z - s * k.y, t * k.y * k.z + s * k.x, t * k.z * k.z + c,
  ];
}

/** The smallest turn that takes the unit direction `from` onto `to`, `share` of the way (0 to 1). */
export function turnBetween(from: Vec3, to: Vec3, share = 1): M3 {
  const k = cross(from, to);
  const sin = Math.hypot(k.x, k.y, k.z);
  const angle = Math.atan2(sin, dot(from, to)) * share;
  return sin > 1e-6 ? axisAngle({ x: k.x / sin, y: k.y / sin, z: k.z / sin }, angle) : ID;
}

/** The bone axis (as a unit vector in its own space) that points nearest `dir` in the model. */
export function nearestAxis(world: M3, dir: Vec3): Vec3 {
  let best = 0, bestDot = 0;
  for (let k = 0; k < 3; k++) {
    const d = world[k]! * dir.x + world[3 + k]! * dir.y + world[6 + k]! * dir.z;
    if (Math.abs(d) > Math.abs(bestDot)) { bestDot = d; best = k; }
  }
  const s = bestDot >= 0 ? 1 : -1;
  return { x: best === 0 ? s : 0, y: best === 1 ? s : 0, z: best === 2 ? s : 0 };
}

// ---- a character's rig ----

const HEAD_EXACT = /^(head|j_head|bip\d*_?head)$/i;
const HEAD_LOOSE = /head/i;
const HEAD_NOT = /end|top|nub|jaw|hair|null|eff|ik|ph_|_2$/i;
const EYE = /^eye_?ball_?([lr])$/i;

/** What is known of a character's skeleton: found once, kept for as long as its bones' list stays the same. */
export interface Rig {
  count: number; // the bones' count it was read from
  slots: Map<number, number>; // each bone's place in the list, by its index
  head: number | null; // the head bone's index
  eyes: number[]; // the eyeballs' indices (none, or left and right)
}

export function learnRig(bones: readonly BoneState[]): Rig {
  const slots = new Map<number, number>();
  bones.forEach((b, k) => slots.set(b.index, k));
  let i = bones.findIndex((b) => b.alias === "head");
  if (i < 0) i = bones.findIndex((b) => HEAD_EXACT.test(b.name));
  if (i < 0) i = bones.findIndex((b) => HEAD_LOOSE.test(b.name) && !HEAD_NOT.test(b.name));
  const eyes = bones.filter((b) => EYE.test(b.name)).map((b) => b.index).slice(0, 2);
  return { count: bones.length, slots, head: i >= 0 ? bones[i]!.index : null, eyes: eyes.length === 2 ? eyes : [] };
}

/** Each wanted bone's rotation and place in the model, from the root down. `local` may stand in for a bone's own
 *  rotation (the game's animation without this mod's pose). */
export class Chain {
  readonly world = new Map<number, M3>();
  readonly pos = new Map<number, Vec3>();
  private readonly bones: readonly BoneState[];
  private readonly rig: Rig;
  private readonly local: (index: number, read: M3) => M3;
  constructor(bones: readonly BoneState[], rig: Rig, local: (index: number, read: M3) => M3) {
    this.bones = bones;
    this.rig = rig;
    this.local = local;
  }

  solve(index: number): void {
    if (this.world.has(index)) return;
    const k = this.rig.slots.get(index);
    const b = k === undefined ? undefined : this.bones[k];
    if (!b) { this.world.set(index, ID); this.pos.set(index, { x: 0, y: 0, z: 0 }); return; }
    const local = this.local(index, fromAngles(b.rotation.yaw, b.rotation.pitch, b.rotation.roll));
    if (b.parent < 0 || b.parent === index) {
      this.world.set(index, local);
      this.pos.set(index, { ...b.translation });
      return;
    }
    this.solve(b.parent);
    const pw = this.world.get(b.parent)!;
    this.world.set(index, mul(pw, local));
    this.pos.set(index, add(this.pos.get(b.parent)!, apply(pw, b.translation)));
  }

  /** The rotation from `ancestor`'s space to `index`'s (the bones between them, as read). */
  between(ancestor: number, index: number): M3 {
    this.solve(ancestor);
    this.solve(index);
    return mul(T(this.world.get(ancestor)!), this.world.get(index)!);
  }
}

/** The actor's model-to-world: its rotation, and its place and scale. */
export function placement(actor: Actor): { R: M3; at: Vec3; scale: number } | null {
  const info = actors.info(actor);
  if (!info?.position) return null;
  const r = info.rotation ?? { yaw: 0, pitch: 0, roll: 0 };
  return { R: fromAngles(r.yaw, r.pitch, r.roll), at: info.position, scale: info.scale?.y || 1 };
}

/** A point of the model in the world. */
export function toWorld(p: { R: M3; at: Vec3; scale: number }, v: Vec3): Vec3 {
  return add(p.at, apply(p.R, { x: v.x * p.scale, y: v.y * p.scale, z: v.z * p.scale }));
}

/** Whether a bone's place in the world looks like a head's (a skeleton whose space is not the actor's would not). */
export function saneHead(p: { R: M3; at: Vec3; scale: number }, v: Vec3): boolean {
  const h = toWorld(p, v).y - p.at.y;
  return h > 0.15 && h < 8;
}
