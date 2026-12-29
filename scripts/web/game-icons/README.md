# Game icon masters

The approved full-size picture for each game. Every device's icon is made from these; never enlarge the 192px files.

| Where | Files | Size |
|---|---|---|
| Phone app (native-3.1), web Games tab | `assets/games/<game>.png` | 192 (shown at 64 points) |
| `/games` page, PSG1 username screen | `public/viewer/icons/<game>.png` | 192 |
| PSG1 Library (`~/MonkeGames-PSG1`) | `cover.png` per flavor, from `scripts/web/gen-psg1-covers.mjs` | 512, a plain square picture (not an adaptive icon: the PSG1 Library zooms those in) |

`stuntmonke.png` is drawn by `scripts/web/gen-stunt-icon.mjs`. The MonkeCaves, Monke KO and MonkeKart masters have no generator in the repo.

`cut/` holds the same monkes without their backgrounds, for the PSG1 covers.
