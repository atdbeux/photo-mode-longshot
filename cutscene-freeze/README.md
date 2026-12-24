# Photo Mode: Cutscene Freeze

A small optional extra for [Photo Mode for Longshot](https://github.com/atdbeux/photo-mode-longshot) (1.16.0 or later).
**It does nothing without Photo Mode.**

With it, when you open Photo Mode in a cutscene:

- the cutscene stops, and goes on when you leave Photo Mode;
- Focal Length works there too.

Without it, Photo Mode still opens in cutscenes, but they keep playing. Outside cutscenes it changes nothing.

## Why is there a warning, and why is the game rebuilt?

Longshot does not let mods pause a cutscene. This one uses the game's own pause instead, which is not one of the things
Longshot offers to mods.

- **The warning**: Longshot marks any mod that does this as *unsafe*, because it has full access to the running game and
  Longshot cannot limit what it does. This one only pauses cutscenes and changes their lens. Its code is short and all
  here. Accept the warning only if you trust it.
- **The rebuild**: the link to the game's pause has to be built into the game. It takes a few minutes the first time, and
  again after some updates, not every time you play.

## Good to know

- After a minute, a moving camera may skip a single frame now and then. That is normal.
- Leave Photo Mode before switching this mod off. If a cutscene ever stays stopped, switch the mod on again.

## For developers

- `hooks.call` calls the game's own pause request and release, the two functions in `sites.toml`.
- `hooks.unsafe` sets the angle the game's camera has just read, for the lens, in `rules.toml`.
- `storage` remembers a pause that was not released, so it is released at the next start.
- Only Photo Mode (`photomode/longshot`) can ask for a pause or a lens. A pause it stops asking for ends within about a
  second.

License: [GPL-3.0-or-later](LICENSE).
