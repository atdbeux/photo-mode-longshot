# Photo Mode for Longshot

A console-style Photo Mode for **Longshot**, the native PC recompilation of *The Legend of Zelda: Ocarina of Time*
(Nintendo Switch 2). Freeze the moment, frame it with a free camera, shape it like a real camera, and save it.

<p align="center">
  <img src="docs/images/photo-ocarina.jpg" width="24%" alt="Young Link playing the ocarina">
  <img src="docs/images/photo-ranch-sunset.jpg" width="24%" alt="Young Link running towards the ranch at sunset">
  <img src="docs/images/photo-owl-death-mountain.jpg" width="24%" alt="The owl carrying Link past Death Mountain">
  <img src="docs/images/photo-epona-death-mountain.jpg" width="24%" alt="Link on Epona before Death Mountain">
</p>

**[⬇ Download the latest release](../../releases/latest)** · Press **L3 + R3** in game · **A controller is required**

> **For Longshot only.** This mod needs Longshot. It does not work on the Switch, in an emulator or with other ports.

## Two mods, one page

| | **Photo Mode** | **Cutscene Freeze** |
|---|---|---|
| What it is | The mod itself | A small optional extra for it |
| Do I need it? | **Yes** | Only to stop cutscenes |
| Works on its own? | **Yes** | No, it needs Photo Mode |
| Unsafe warning? | No | Yes |
| Rebuilds the game? | No | Yes, usually just once (a few minutes) |

**Not sure? Install only Photo Mode.** You can add Cutscene Freeze any time.

**What changes in a cutscene**

| In a cutscene | Photo Mode alone | With Cutscene Freeze |
|---|---|---|
| Free camera, film looks, depth of field, tilt-shift | Yes | Yes |
| Stop the cutscene | No, it keeps playing | **Yes** |
| Change the focal length | No | **Yes** |

Outside cutscenes, Photo Mode does everything by itself.

**Why are they separate?** Longshot does not let mods pause a cutscene. Cutscene Freeze gets around that by using the
game's own pause, which is not one of the things Longshot offers to mods. That has two costs:

- **A warning.** Longshot marks any mod that does this as *unsafe*, because it has full access to the running game and
  Longshot cannot limit what it does. This one only pauses cutscenes and changes their lens, and all of its code is in
  [`cutscene-freeze/`](cutscene-freeze) for anyone to read. Accept the warning only if you trust it.
- **A rebuild.** The link to the game's pause has to be built into the game, so Longshot builds it again. This is not
  every time you play: just the first time, and after some updates.

Keeping it separate means nobody has to accept either one just to take photos.

## What it does

![The Photo Mode menu, Camera tab](docs/images/menu-camera.jpg)

| Tab | Settings |
|---|---|
| **Camera** | Focal Length (12–300 mm), Tilt (Dutch angle), Camera Speed, Time (Frozen / Animated), Look at Camera (Off, Head & Eyes, Eyes Only), Control Link |
| **Lens** | Depth of Field from the scene's real depth, Focus (Auto or Manual), Focus Distance, Aperture (f/1.2–f/22), Tilt-Shift (Sharp Band, Blur) |
| **Film** | 15 film looks, Film Strength, Exposure, Contrast, Saturation, Temperature, Vignette, Chromatic Aberration, Diffusion |
| **Frame** | Aspect Ratio (Screen, 16:9, 21:9, 32:9, 3:2, 4:3, 1:1, 4:5, 9:16), Border, Composition Guide |

- **Looks like part of the game**: the menu follows the style of the game's own, down to the lettering. The artwork is
  the mod's own; the font and one small ornament are read from your copy of the game, never included here.
- **15 film looks**, after the most loved film stocks and grades: Portrait 400, Chrome 64, Velvet 50, Reportage,
  Tungsten 800 (with halation), Gold 200, Superia 400, Ektar 100, Bleach Bypass, Teal & Orange, Three-Strip,
  Pan 50, Instant, **Satie** (a Paris-around-1900 glass-plate portrait) and **Infrared** (leaves red, skies deep blue).
- **Diffusion**, a mist filter: the lights glow softly, as in films of the 1970s.
- **Tilt-Shift**: a sharp band across the picture, blurred above and below, so a real place looks like a miniature
  model. Move the band up or down and choose how strong the blur is. Best from high up, looking down.
- **Look at Camera** turns those within 2 metres of the camera to look into the lens, gently. *Head & Eyes* turns their
  heads as far as a neck turns and their eyes the rest of the way; *Eyes Only* moves just their eyes, for a sideways
  glance. With time frozen, the world runs for a moment so they can turn, then it is held again.
- **Control Link** lets you walk Link into place while the camera stays where you left it; L3 + R3 goes back to the
  camera. Not in cutscenes.
- **A free camera** that flies anywhere, through walls and the ground. The sticks have a dead zone and a gentle curve,
  so small corrections are precise and never jerky.
- **Exact aspect ratios and borders**: Fine White, Gallery Black, Instant Film, Gold Line, Cinema Film.
- **Opens with the world frozen**, every time. Your settings last until you close the game.
- **Works in cutscenes** too: the game's HUD and text boxes are hidden. A cutscene keeps playing while you
  frame it, unless you add **[Cutscene Freeze](#two-mods-one-page)**.
- The on-screen prompts show **your own controller's buttons** (PlayStation, Xbox or Nintendo).

The film look, vignette and border are in the photo. The menu, the prompts, the focus point and the composition guide
never are.

![The Film tab, with Ektar 100](docs/images/menu-film-ektar.jpg)

![The Film tab, with Satie and a 4:5 frame](docs/images/menu-film-satie.jpg)

## Install

### Photo Mode

1. Download `Photo-Mode-for-Longshot-<version>.zip` from the **[latest release](../../releases/latest)** and unzip it.
2. In Longshot: **Mods → Add mods → Add a file**, and pick `photo-mode-longshot-<version>.lsmod`.
   Longshot asks for the mod's permissions (camera, input, HUD, screen effects, screenshots, characters' poses).
3. In game, press **L3 + R3** together (both sticks in).

### Cutscene Freeze (optional)

Install Photo Mode first. Then:

1. Download `Cutscene-Freeze-<version>.zip` from the same **[latest release](../../releases/latest)** and unzip it.
2. In Longshot: **Mods → Add mods → Add a file**, and pick `photo-mode-cutscene-freeze-<version>.lsmod`.
3. Read Longshot's warning and accept it ([why there is one](#two-mods-one-page)). Longshot then builds the game again,
   which takes a few minutes.
4. In a cutscene, press **L3 + R3**. It stops, and goes on when you leave Photo Mode.

To go back, switch Cutscene Freeze off or remove it. Photo Mode keeps working.

### Photo Developer (optional, Windows)

A Longshot mod cannot crop or write files itself, so photos are saved at the screen's size with the black bars of
the frame you chose. **Photo Developer** is a small PowerShell script that fixes that: within a second of each photo,
it crops it to **exactly** your aspect ratio (4:5 on a 1080p screen is 864 × 1080) and saves it as
`Longshot_<time>.png`, in a **Longshot Photo Mode** folder in your Pictures.

- Double-click `Install Photo Developer.bat` in the `Photo Developer` folder. No administrator rights; it starts
  hidden with Windows. If SmartScreen warns you, choose *More info → Run anyway*. The scripts are plain text in
  [`tools/`](tools): read exactly what they do.
- To remove it, double-click `Uninstall Photo Developer.bat`. Your photos are kept.

Photos are saved to `%APPDATA%\Longshot\screenshots\photomode\longshot\`. Some Longshot versions save them in the
game's own folder instead (`%LOCALAPPDATA%\Longshot\data\versions\...\user\screenshots\photomode\longshot\`):
Photo Developer looks there too and puts every photo in the folder above.

## Controls

| Action | Controller (Switch layout) |
|---|---|
| Open / close Photo Mode | L3 + R3 |
| Move | Left stick |
| Look | Right stick |
| Down / Up | ZL / ZR |
| Previous / next tab | L / R |
| Choose a setting | D-pad up / down |
| Change it | D-pad left / right |
| Take photo | A |
| Hide / show menu | X |
| Reset setting (hold: reset all) | Y |
| Exit | B |

The buttons sit in the same places on PlayStation and Xbox controllers. The open button can be changed on the mod's
page (F1 → Mods → Photo Mode).

## Questions

### L3 + R3 also opens Longshot's Progress window. What do I do?

Longshot recently gave its own **Progress** window the same shortcut, L3 + R3. Change Longshot's shortcut to something
else, and L3 + R3 is Photo Mode's alone again:

1. In game, press **F1**, go to **Gameplay** and scroll down to **Progress**.
2. In **Open the Progress window**, select the second box (the controller's) and press another button, such as the
   touchpad.

The Progress window still opens with **F2** on the keyboard.

## Gallery

<p align="center">
  <img src="docs/images/photo-owl-flight.jpg" width="19%" alt="The owl carrying Link over the cliffs">
  <img src="docs/images/photo-stalchild-fight.jpg" width="19%" alt="Young Link fighting a Stalchild at night">
  <img src="docs/images/photo-stalchild.jpg" width="19%" alt="A Stalchild against the night sky">
  <img src="docs/images/photo-link-navi.jpg" width="19%" alt="Link and Navi in Hyrule Field">
  <img src="docs/images/photo-death-mountain-night.jpg" width="19%" alt="Death Mountain at night">
  <img src="docs/images/photo-epona-bw.jpg" width="19%" alt="Link riding Epona, in black and white">
  <img src="docs/images/photo-navi-bw.jpg" width="19%" alt="Link and Navi in the grass, in black and white">
  <img src="docs/images/photo-run-bw.jpg" width="19%" alt="Link running, in black and white">
  <img src="docs/images/photo-ranch-hand.jpg" width="19%" alt="A ranch hand resting in the barn">
  <img src="docs/images/photo-barn.jpg" width="19%" alt="Inside the barn">
</p>

## Notes

- Controller only: mouse and keyboard are not supported.
- Opening a door or a warp closes Photo Mode.
- Depth of field uses a preview feature of Longshot's mod API: with some upscaler or HDR settings it may not run
  (the mod tells you when).
- Look at Camera turns heads and eyes only: what characters are doing, and their faces, are the game's own. A few
  characters have no eyes the mod can turn.
- Tested on Windows 11 with an RTX 3060, in SDR. HDR output has not been tested.

## Building from source

Cutscene Freeze is a mod of its own, in [`cutscene-freeze/`](cutscene-freeze): the same commands work from that folder
(it has no shaders). `mod check` and `mod pack` read every folder inside a mod, so run Photo Mode's from a copy without
`cutscene-freeze`.

With Longshot installed, from this folder:

```
Longshot.exe mod types      # the API's types, for the editor and the checks
Longshot.exe mod shaders    # effects/*.glsl to .spv
Longshot.exe mod test       # the tests, over a fake game
Longshot.exe mod check      # manifest, TypeScript, lint, permissions
Longshot.exe mod pack --out photo-mode-longshot.lsmod
```

## Made with AI

The code, shaders and scripts were written by **Claude** (an AI by Anthropic) working with me. I designed it,
directed every change and tested it in the game. The source is all here, so you know exactly what you are installing.

## License

[GPL-3.0-or-later](LICENSE).

This is a fan-made mod, not affiliated with or endorsed by Nintendo. *The Legend of Zelda* and *Ocarina of Time* are
trademarks of Nintendo. The screenshots are of the game, taken with this mod.
