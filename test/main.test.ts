// Photo Mode's tests on the fake game: open with L3 + R3, the camera taken, the world held, the menu drawn, values
// changed with the D-pad, the effects made, the photo taken, and everything given back on exit.

import type { Tests } from "longshot/testing";

async function inPlay(game: Parameters<Extract<Tests[string], Function>>[0]) {
  game.enterMap("Hyrule Field", { age: "adult" });
  game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
  game.camera.set({ position: { x: 0, y: 2, z: -5 }, target: { x: 0, y: 1.5, z: 0 }, fov: 45 });
  await game.frames(3);
}

async function openPhotoMode(game: Parameters<Extract<Tests[string], Function>>[0]) {
  game.input.setPad({ buttons: { ls: true, rs: true } });
  await game.frames(2);
  game.input.setPad({ buttons: { ls: false, rs: false } });
  await game.frames(2);
}

async function tap(game: Parameters<Extract<Tests[string], Function>>[0], button: string) {
  game.input.setPad({ buttons: { [button]: true } });
  await game.frames(1);
  game.input.setPad({ buttons: { [button]: false } });
  await game.frames(1);
}

/** The side of a switch that is lit: its label's text is followed by its two sides, the other one dim. */
function chosen(game: Parameters<Extract<Tests[string], Function>>[0], label: string): string | undefined {
  const all = game.ui.nodes("hud").filter((n) => n.kind === "Text");
  // (a text's last copy is the text itself, the ones before it its shadow)
  const texts = all.filter((n, i) => n.text !== all[i + 1]?.text);
  const at = texts.findIndex((n) => n.text === label);
  const ink = String(game.ui.look(texts[at]!).color);
  return texts.slice(at + 1, at + 3).find((n) => String(game.ui.look(n).color) === ink)?.text ?? undefined;
}

export default {
  "L3 + R3 opens Photo Mode: camera, pause, menu and effects": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    assert.equal(game.camera.view?.overridden, true, "the camera is Photo Mode's");
    assert.equal(game.state().mode, "paused", "the world is frozen");
    assert.match(game.ui.text(), /Photo Mode/, "the panel is drawn");
    assert.match(game.ui.text(), /Focal Length/);
    assert.ok(game.gfx.effects.length >= 1, "the grade effect runs");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "the D-pad and tabs change values; depth of field adds its effect": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    // Tilt is the second row of Camera
    await tap(game, "dpadDown");
    await tap(game, "dpadRight");
    await game.frames(2);
    assert.ok(Math.abs((game.camera.view?.roll ?? 0) - 1) < 0.01, `tilted 1 degree: ${game.camera.view?.roll}`);
    // Lens tab, Depth of Field on
    await tap(game, "r");
    await tap(game, "dpadRight");
    await game.frames(2);
    assert.match(game.ui.text(), /Aperture/, "the lens rows show");
    assert.ok(game.gfx.effects.length >= 2, `depth of field's effect: ${game.gfx.effects.length}`);
    // Film tab, a film look; and Infrared, one step back round the list
    await tap(game, "r");
    await tap(game, "dpadRight");
    assert.match(game.ui.text(), /Portrait 400/);
    await tap(game, "dpadLeft");
    await tap(game, "dpadLeft");
    assert.match(game.ui.text(), /Infrared/);
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "Look at Camera lets the world run a moment for the heads to turn, then holds it again": async (game, assert) => {
    await inPlay(game);
    game.setActor("malon", { type: "NpcCommon", file: "Npc_Hylia_Malon_Adult", position: { x: 0.5, y: 0, z: 2 }, rotation: { yaw: 180, pitch: 0, roll: 0 } });
    await game.frames(2);
    await openPhotoMode(game);
    assert.equal(game.state().mode, "paused", "frozen");
    // Look at Camera is the last row of the Camera tab
    for (let i = 0; i < 4; i++) await tap(game, "dpadDown");
    assert.match(game.ui.text(), /Look at Camera\s+Off/);
    await tap(game, "dpadRight");
    assert.match(game.ui.text(), /Look at Camera\s+Head & Eyes/);
    await game.frames(5);
    assert.notEqual(game.state().mode, "paused", "the world runs a moment");
    await game.frames(70);
    assert.equal(game.state().mode, "paused", "and is held again");
    await tap(game, "dpadRight");
    assert.match(game.ui.text(), /Look at Camera\s+Eyes Only/);
    await tap(game, "b");
    await game.frames(3);
    assert.notEqual(game.camera.view?.overridden, true, "the camera is the game's again");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "always opens frozen, even after it was left Animated; nothing is saved": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    for (let i = 0; i < 3; i++) await tap(game, "dpadDown");
    await tap(game, "dpadRight");
    assert.equal(chosen(game, "Time"), "Animated");
    await tap(game, "b");
    await game.frames(3);
    await openPhotoMode(game);
    assert.equal(chosen(game, "Time"), "Frozen");
    assert.equal(game.state().mode, "paused", "frozen");
    await tap(game, "b");
    await game.frames(3);
  },

  "opens in a cutscene: the game's HUD hidden, time left playing": async (game, assert) => {
    await inPlay(game);
    game.setState({ mode: "movie" });
    await game.frames(2);
    await openPhotoMode(game);
    assert.equal(game.camera.view?.overridden, true, "the camera is Photo Mode's");
    assert.match(game.ui.text(), /Photo Mode/);
    assert.equal(chosen(game, "Time"), "Animated", "a cutscene cannot be frozen");
    assert.match(game.ui.text(), /Cutscenes can't be frozen/);
    assert.ok(game.hudHidden, "the game's HUD is hidden");
    await tap(game, "b");
    await game.frames(3);
    assert.notEqual(game.camera.view?.overridden, true, "the camera is the game's again");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "a cutscene is held still with the Cutscene Freeze add-on, and let go on exit": async (game, assert) => {
    const addOn = game.fakeMod("photomode/cutscene-freeze", {
      version: "1.0.0",
      exports: { hold: () => true, letGo: () => {}, lens: () => true, gameLens: () => 0 },
    });
    const count = (name: string) => addOn.calls.filter((c) => c.name === name).length;
    await inPlay(game);
    game.setState({ mode: "movie" });
    await game.frames(2);
    await openPhotoMode(game);
    await game.frames(90);
    assert.equal(chosen(game, "Time"), "Frozen");
    assert.ok(count("hold") >= 4, `asked again and again: ${count("hold")}`);
    assert.equal(count("letGo"), 0);
    await tap(game, "b");
    await game.frames(5);
    const asked = count("hold");
    assert.equal(count("letGo"), 1, "let go");
    await game.frames(60);
    assert.equal(count("hold"), asked, "not asked for any more");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "an add-on that cannot hold the cutscene leaves it playing, and says so": async (game, assert) => {
    game.fakeMod("photomode/cutscene-freeze", { version: "1.0.0", exports: { hold: () => false, letGo: () => {}, lens: () => true, gameLens: () => 0 } });
    await inPlay(game);
    game.setState({ mode: "movie" });
    await game.frames(2);
    await openPhotoMode(game);
    await game.frames(20);
    assert.equal(chosen(game, "Time"), "Animated");
    assert.match(game.ui.text(), /Cutscenes can't be frozen/);
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "a held cutscene: its own lens at first, then Focal Length, depth of field and tilt-shift": async (game, assert) => {
    const addOn = game.fakeMod("photomode/cutscene-freeze", {
      version: "1.1.0",
      // (50 mm)
      exports: { hold: () => true, letGo: () => {}, lens: () => true, gameLens: () => 27 },
    });
    const lenses = () => addOn.calls.filter((c) => c.name === "lens").map((c) => c.args[0] as number);
    await inPlay(game);
    game.setState({ mode: "movie" });
    await game.frames(2);
    await openPhotoMode(game);
    await game.frames(30);
    assert.match(game.ui.text(), /Focal Length\s+50 mm/, "it starts at the cutscene's lens");
    assert.deepEqual(lenses(), [], "which is left alone");
    await tap(game, "dpadRight");
    await game.frames(2);
    assert.match(game.ui.text(), /Focal Length\s+60 mm/);
    assert.ok(Math.abs(lenses()[0]! - 22.62) < 0.01, `60 mm: ${lenses()[0]}`);
    await game.frames(60);
    assert.ok(lenses().length >= 4, "asked again and again");
    await tap(game, "dpadLeft");
    await game.frames(2);
    assert.equal(lenses().at(-1), 0, "back at its own: the cutscene's lens exactly");
    await tap(game, "dpadRight");
    await tap(game, "r");
    await tap(game, "dpadRight");
    assert.equal(chosen(game, "Depth of Field"), "On");
    const dof = game.gfx.effects.find((e) => e.shader.includes("dof"));
    assert.equal(dof?.params.focalMM?.[0], 60, "it blurs as the lens in use");
    for (let i = 0; i < 4; i++) await tap(game, "dpadDown");
    while (!(chosen(game, "Tilt-Shift") === "On")) {
      await tap(game, "dpadUp");
      await tap(game, "dpadRight");
      if (game.gfx.effects.some((e) => e.shader.includes("tiltshift"))) break;
    }
    assert.ok(game.gfx.effects.some((e) => e.shader.includes("tiltshift")));
    await tap(game, "b");
    await game.frames(3);
    assert.equal(lenses().at(-1), 0, "given back on exit");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "Control Link: he walks while the camera stays, and L3 + R3 brings the camera back": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    // the camera is flown a little first
    game.input.setPad({ left: { x: 0.8, y: 0 } });
    await game.frames(20);
    game.input.setPad({ left: { x: 0, y: 0 } });
    await game.frames(60);
    const at = { ...game.camera.view!.position };
    for (let i = 0; i < 5; i++) await tap(game, "dpadDown");
    assert.equal(chosen(game, "Control Link"), "Off");
    game.input.setPad({ buttons: { dpadRight: true } });
    await game.frames(3);
    assert.equal(game.state().mode, "play", "the world runs");
    assert.equal(game.input.gameReads.buttons.dpadRight, false, "the press that chose it is not Link's");
    game.input.setPad({ buttons: { dpadRight: false } });
    await game.frames(2);
    game.input.setPad({ buttons: { a: true }, left: { x: 0, y: 1 } });
    await game.frames(30);
    assert.equal(game.input.gameReads.buttons.a, true, "A is Link's");
    assert.ok(game.input.gameReads.left.y > 0.9, "and the stick");
    assert.equal(game.camera.view!.overridden, true);
    for (const k of ["x", "y", "z"] as const) assert.ok(Math.abs(game.camera.view!.position[k] - at[k]) < 1e-3, `the camera stays: ${k}`);
    assert.doesNotMatch(game.ui.text(), /Focal Length/, "no menu");
    assert.match(game.ui.text(), /Back to Camera/);
    game.input.setPad({ buttons: { a: false }, left: { x: 0, y: 0 } });
    await openPhotoMode(game); // (L3 + R3)
    assert.equal(game.state().mode, "paused", "frozen again");
    assert.equal(chosen(game, "Control Link"), "Off");
    for (const k of ["x", "y", "z"] as const) assert.ok(Math.abs(game.camera.view!.position[k] - at[k]) < 1e-3, `where it was: ${k}`);
    game.input.setPad({ buttons: { a: true } });
    await game.frames(2);
    assert.equal(game.input.gameReads.buttons.a, false, "A takes the photo again");
    game.input.setPad({ buttons: { a: false } });
    await game.frames(30);
    await tap(game, "b");
    await game.frames(2);
    assert.equal(game.camera.view!.overridden, false);
    assert.equal(game.state().mode, "play");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "Control Link is not there in a cutscene, and one that begins meanwhile closes Photo Mode": async (game, assert) => {
    await inPlay(game);
    game.setState({ mode: "movie" });
    await game.frames(2);
    await openPhotoMode(game);
    assert.match(game.ui.text(), /Look at Camera/);
    assert.doesNotMatch(game.ui.text(), /Control Link/);
    await tap(game, "b");
    game.setState({ mode: "play" });
    await game.frames(3);
    await openPhotoMode(game);
    for (let i = 0; i < 5; i++) await tap(game, "dpadDown");
    await tap(game, "dpadRight");
    await game.frames(5);
    assert.match(game.ui.text(), /Back to Camera/);
    game.setState({ mode: "movie" });
    await game.frames(3);
    assert.equal(game.camera.view!.overridden, false, "the cutscene has its own view");
    assert.doesNotMatch(game.ui.text(), /Back to Camera/);
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "Tilt-Shift (Lens tab) adds its effect, with its band and blur": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    await tap(game, "r");
    await tap(game, "dpadDown");
    assert.equal(chosen(game, "Tilt-Shift"), "Off");
    await tap(game, "dpadRight");
    assert.equal(chosen(game, "Tilt-Shift"), "On");
    assert.match(game.ui.text(), /Sharp Band\s+Middle/);
    const fx = game.gfx.effects.find((e) => e.shader.includes("tiltshift"));
    assert.ok(fx, "the tilt-shift effect runs");
    assert.equal(fx!.params.centre?.[0], 0.5, "the band in the middle");
    await tap(game, "dpadDown");
    await tap(game, "dpadRight");
    assert.match(game.ui.text(), /Sharp Band\s+5% up/);
    await tap(game, "b");
    await game.frames(3);
    assert.equal(game.gfx.effects.length, 0, "no effect left");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "the sticks move the camera": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    const before = game.camera.view!.position;
    game.input.setPad({ left: { y: 1 } });
    await game.frames(30);
    game.input.setPad({ left: { y: 0 } });
    await game.frames(1);
    const after = game.camera.view!.position;
    assert.ok(after.z > before.z + 0.5, `moved forward: ${before.z} -> ${after.z}`);
    assert.equal(game.input.gameReads.left.y, 0, "Link does not move");
  },

  "controller only: F6 does not open it": async (game, assert) => {
    await inPlay(game);
    game.input.tapKey("F6");
    await game.frames(3);
    assert.notEqual(game.camera.view?.overridden, true, "the camera is the game's");
    assert.doesNotMatch(game.ui.text(), /Photo Mode/);
  },

  "A takes the photo and stays in Photo Mode": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    await tap(game, "a");
    await game.waitFor(() => game.logs.some((l) => /photo: /.test(l.text)), 600);
    await game.frames(2);
    assert.equal(game.camera.view?.overridden, true, "still in Photo Mode");
    assert.match(game.ui.text(), /Photo saved/);
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },

  "B exits and gives everything back": async (game, assert) => {
    await inPlay(game);
    await openPhotoMode(game);
    await tap(game, "b");
    await game.frames(2);
    assert.equal(game.camera.view?.overridden, false);
    assert.notEqual(game.state().mode, "paused");
    assert.equal(game.gfx.effects.length, 0, "no effect left");
    assert.doesNotMatch(game.ui.text(), /Photo Mode/, "the panel is gone");
    assert.equal(game.faults.length, 0, `no faults: ${JSON.stringify(game.faults)}`);
  },
} satisfies Tests;
