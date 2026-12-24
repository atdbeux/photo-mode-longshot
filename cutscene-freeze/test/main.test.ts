// The add-on with the real Photo Mode beside it (its folder next to this one), on the fake game: what the game's pause
// manager is asked, and that no pause is ever left behind.

import type { FakeGame, Tests } from "longshot/testing";

const CLICK_PAUSE = 0xfbad2d6a;
const DEBUG_PAUSE = 0x2d67e2da;
const asked = (game: FakeGame, name: string, type = CLICK_PAUSE) =>
  game.sites.calls(name).filter((c) => c.type === type).length;
/** Pauses the game holds now. */
const holds = (game: FakeGame, type = CLICK_PAUSE) =>
  asked(game, "pauseRequest", type) - asked(game, "pauseRelease", type);

async function press(game: FakeGame, ...buttons: string[]) {
  game.input.setPad({ buttons: Object.fromEntries(buttons.map((b) => [b, true])) });
  await game.frames(2);
  game.input.setPad({ buttons: Object.fromEntries(buttons.map((b) => [b, false])) });
  await game.frames(2);
}

async function photoModeInCutscene(game: FakeGame) {
  const photoMode = game.addMod("..");
  game.enterMap("Hyrule Field", { age: "adult" });
  game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
  game.camera.set({ position: { x: 0, y: 2, z: -5 }, target: { x: 0, y: 1.5, z: 0 }, fov: 45 });
  await game.frames(3);
  game.setState({ mode: "movie" });
  await game.frames(2);
  await press(game, "ls", "rs");
  await game.frames(30);
  return photoMode;
}

export default {
  "Photo Mode holds a cutscene with one pause, and lets it go on exit": async (game, assert) => {
    const photoMode = await photoModeInCutscene(game);
    assert.equal(asked(game, "pauseRequest"), 1);
    assert.equal(game.sites.calls("pauseRequest")[0].type, CLICK_PAUSE);
    await game.frames(300);
    assert.equal(asked(game, "pauseRequest"), 1, "still the one");
    assert.equal(holds(game), 1);
    await press(game, "b");
    await game.frames(10);
    assert.equal(game.sites.calls("pauseRelease")[0]?.type, CLICK_PAUSE);
    assert.equal(holds(game), 0, "the cutscene goes on");
    assert.equal(game.faults.length + photoMode.faults.length, 0);
  },

  "Photo Mode gone without a word: the cutscene is let go within about a second": async (game, assert) => {
    const photoMode = await photoModeInCutscene(game);
    assert.equal(holds(game), 1);
    photoMode.stop();
    await game.frames(90);
    assert.equal(holds(game), 0);
  },

  "a long hold never lets the cutscene go, and shows Longshot a pause it knows for a frame at a time": {
    timeout: 5000,
    async run(game, assert) {
      await photoModeInCutscene(game);
      await game.frames(60 * 50);
      assert.equal(asked(game, "pauseRequest", DEBUG_PAUSE), 0, "none needed yet");
      let row = 0, longest = 0, gap = 0, widest = 0;
      for (let i = 0; i < 60 * 20; i++) {
        await game.frames(1);
        const on = holds(game, DEBUG_PAUSE);
        assert.ok(on === 0 || on === 1);
        row = on ? row + 1 : 0;
        longest = Math.max(longest, row);
        gap = on || asked(game, "pauseRequest", DEBUG_PAUSE) === 0 ? 0 : gap + 1;
        widest = Math.max(widest, gap);
      }
      assert.equal(longest, 1, "a frame at a time");
      assert.ok(widest < 100, `often enough (2 seconds are 120 frames): ${widest}`);
      assert.ok(asked(game, "pauseRequest", DEBUG_PAUSE) >= 8);
      assert.equal(asked(game, "pauseRequest"), 1, "one hold");
      assert.equal(asked(game, "pauseRelease"), 0, "never let go");
      await press(game, "b");
      await game.frames(10);
      assert.equal(holds(game), 0);
      assert.equal(holds(game, DEBUG_PAUSE), 0, "nothing left behind");
    },
  },

  "switched off while holding, then on again: the cutscene is let go": async (game, assert) => {
    const photoMode = await photoModeInCutscene(game);
    const before = asked(game, "pauseRelease");
    photoMode.stop();
    await game.turnOff();
    await game.turnOn();
    await game.frames(10);
    assert.equal(asked(game, "pauseRelease"), before + 1);
  },

  "in play it does nothing: Photo Mode uses Longshot's own pause": async (game, assert) => {
    game.addMod("..");
    game.enterMap("Hyrule Field", { age: "adult" });
    await game.frames(3);
    await press(game, "ls", "rs");
    await game.frames(60);
    assert.equal(game.state().mode, "paused");
    assert.equal(asked(game, "pauseRequest"), 0);
  },
} satisfies Tests;
