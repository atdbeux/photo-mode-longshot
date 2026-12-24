# Changelog

## 1.18.0

- **A new look, in the manner of the game's own menus**: a parchment header with the tabs, a wooden panel, the game's
  own lettering, orange values and the white frame round the chosen one. The button prompts, messages and title match.
- Larger text with a soft shadow, and a slider's number beside its bar, always on a dark ground.
- A setting with two choices shows both side by side.

## 1.17.0

- **Control Link** (Camera tab): walk Link into place while the camera stays where you left it. The world runs and the
  game's own HUD is back meanwhile; L3 + R3 returns to the camera and freezes the moment again. Not in cutscenes, and one
  that begins while you control him closes Photo Mode.

## 1.16.0

- **Focal Length in cutscenes**, with the *Cutscene Freeze* add-on 1.1.0. A cutscene opens with its own lens and keeps it
  until you choose another. Depth of Field follows the lens, so longer ones blur more there too.
- Focal Length 300 mm goes as narrow as Longshot allows (5 degrees); before, it changed nothing.

## 1.15.0

- **Cutscenes can be held still** with an optional add-on, *Photo Mode: Cutscene Freeze*. It is a mod of its own because
  it needs an unsafe permission and a rebuild of the game. Without it, nothing changes: a cutscene keeps playing.

## 1.14.1

Look at Camera:

- **Only those close to the camera** look into the lens: within 2 metres, where it was 18.
- **Smoother**: heads and eyes turn every frame, and a head never snaps round when the camera passes behind it.
- **With time frozen**, moving the camera close to someone new and stopping lets the world run for a moment, so they
  turn too; then it is held again.

## 1.14.0

- **Tilt-Shift** (Lens tab): a sharp band across the picture, blurred above and below, for the miniature look. Sharp
  Band moves it up or down; Tilt-Shift Blur sets how strong the blur is.
- **Cutscenes**: Photo Mode opens in them, with the game's HUD and text boxes hidden. The game cannot hold a cutscene
  still, so it keeps playing (Time shows Animated, with a short notice).
- **Always opens frozen**, whatever Time was set to last.
- **Settings are no longer saved** between game sessions; they last until you close the game. The *storage*
  permission is gone.
- **Photo Developer** also finds photos that newer Longshot versions save in the game's own folder, and puts them with
  the others. Run `Install Photo Developer.bat` again to update it.

## 1.13.1

Leaner again, after trying 1.13.0 in the game:

- Kept: **Infrared**, and **Diffusion**, which moves to the Film tab.
- Removed: Fog, Fisheye, Zoom Blur, the bokeh shapes (back to round), and the Pocket Camera, Console 64, Aged Print,
  Watercolour and Tri-X 400 looks. A photo set to a removed look opens with no film look.

## 1.13.0

- Lens: Fisheye, Diffusion, Zoom Blur, and the bokeh's shape (Round, Triforce, Anamorphic).
- Fog (Camera tab).
- Film looks: Infrared, Pocket Camera, Console 64, Aged Print, Watercolour.

## 1.12.2

The first release on GitHub. New since 1.9.0:

- **Look at Camera** (Camera tab): everyone nearby looks into the lens, gently. *Head & Eyes* turns heads as far as a
  neck turns and eyes the rest of the way; *Eyes Only* moves just the eyes.
- **Settings are remembered** between game sessions (focal length and Look at Camera start fresh).
- **Smoother camera**: a dead zone and a response curve on the sticks, and an ease on the camera's speed, so small
  corrections are precise and a thumb's tremor never jolts the view.
- **Lighter**: the screen redraws only what changed.
- **Panel**: the title and tabs stay in place when you change tabs; only the foot of the panel moves.
- New permissions: *actors.read* and *actors.pose* (Look at Camera) and *storage* (your settings).

## 1.9.0

The first public release: free camera, focal length, tilt, depth of field, 15 film looks, aspect ratios, borders,
composition guides and Photo Developer.
