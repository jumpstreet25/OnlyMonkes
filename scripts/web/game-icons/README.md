# Game icon masters

The approved full-size picture for each game. Every device's icon is made from these; never enlarge the 192px files.

| Where | Files | Size |
|---|---|---|
| Phone app (native-3.1), web Games tab | `assets/games/<game>.png` | 192 (shown at 64 points) |
| `/games` page, PSG1 username screen | `public/viewer/icons/<game>.png` | 192 |
| PSG1 Library (`~/MonkeGames-PSG1`) | `ic_launcher_foreground_inner.png` per flavor | 512, 25dp inset (the PSG1 Library shows only the middle ~58dp of 108), background = the picture's edge colour |

`stuntmonke.png` is drawn by `scripts/web/gen-stunt-icon.mjs`. The MonkeCaves, Monke KO and MonkeKart masters have no generator in the repo.
