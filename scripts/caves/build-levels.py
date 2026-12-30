#!/usr/bin/env python3
"""MonkeCaves level builder → public/viewer/caves-levels.js and caves-arenas.js (Jungle Royale)
(+ a top-down PNG per cave / arena).

Each cave is laid out as rooms (rectangles), halls (axis-aligned polylines) and things
placed by coordinate. The builder carves them into rock, then checks the cave plays:
  - the start reaches every badge it needs, in order, without walking through a door it
    can't open yet
  - the exit is reachable only after the last badge (so badge doors can't be skipped)
  - every enemy and pickup sits on open floor
Run: python3 scripts/caves/build-levels.py [--png DIR]

Map letters (caves.js): # rock  C chart wall  B crate  S secret wall  D exit  d door
  V vines  T carved monke head  Z bamboo  W waterfall   (jungle walls, caves-world.js)
  P start  b bananas  h/H health small/big  q/Q ammo battery/Seeker phone  I monke idol
  Y banana tree  F torch (both block)  M glowing mushroom
  1 2 3 blue/pink/gold badge  7 8 9 blue/pink/gold door
  J jeet  G rug goblin  X boss  c cookie  n notification bat  a pop-up ad  K gatekeeper  E algorithm eye
  A autoplay video  N notification hub  L like bomb   (caves 5–9, 2026-12-02)
  R Jungle Royale spawn point (arenas only)
Jungle caves also carry `floor` rows (g grass, m mud, w water, s stone) and `ceil` rows
(o open sky, l lit) so clearings are sunlit and tunnels are dark. Open sky only where you are
really outside (owner 2026-12-05): a bright room inside a cave is sky="lit", lit like daylight
under its own ceiling.
Floor heights (2026-11-23, caves-sim.js): `ht` on rooms/blobs/halls and `stairs()`, in eighths
of a wall (0 = normal, −8 = a full wall down, +3 the highest a floor may go, since the ceiling
is at 8). Emitted as `height` rows, letter = chr(105 + eighths) (i = 0). A walker steps up at
most 2 eighths; dropping is free. check() refuses a cave where any floor you can reach can't
walk back out to the exit.
Every cave layout here is our own.
"""
import json, math, random, struct, sys, zlib
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/viewer/caves-levels.js"
OUT_ARENAS = ROOT / "public/viewer/caves-arenas.js"
FLOORISH = set(".PRbhHqQIMJGXcnaKEANL123")
THINGS = "bhHqQIMJGXcnaKEANL123"
FOE_CH = "JGXcnaKEANL"
DOOR_OF = {"7": "1", "8": "2", "9": "3"}


class Cave:
    def __init__(self, name, w, h, boss=None, theme=None, par=None, seed=1):
        self.name, self.w, self.h, self.boss, self.theme, self.par = name, w, h, boss, theme, par
        self.g = [["#"] * w for _ in range(h)]
        self.fl = [["."] * w for _ in range(h)]   # floor texture per cell ("." = level default)
        self.sky = [["."] * w for _ in range(h)]  # "o" = open sky
        self.ht = [[0] * w for _ in range(h)]     # floor height in eighths of a wall
        self.roof = [[1] * w for _ in range(h)]   # ceiling height in walls (1–6), 2026-12-04
        self.carved = [[False] * w for _ in range(h)]  # ever floor (a wall letter there now is a prop)
        self.looks = {}                           # secret wall (x, y) → the wall letter it looks like
        self.rng = random.Random(seed)

    def _raise(self, cells, roof, sky, size):
        """Ceilings only go up where rooms overlap. Default by size: a hall is 1, a room 5+ across 2,
        9+ across 3; a sunlit room's walls rise at least 3 before the sky."""
        r = roof if roof is not None else (3 if size >= 9 else 2 if size >= 5 else 1)
        if sky: r = max(r, 3)
        for i, j in cells:
            self.roof[j][i] = max(self.roof[j][i], r)

    def _mark(self, i, j, floor, sky, ht=None):
        self.g[j][i] = "."; self.carved[j][i] = True
        if ht is not None: self.ht[j][i] = ht
        if floor: self.fl[j][i] = floor
        if sky: self.sky[j][i] = "l" if sky == "lit" and self.sky[j][i] != "o" else "o"

    def _ring(self, cells, wall):
        for i, j in cells:
            for dj in (-1, 0, 1):
                for di in (-1, 0, 1):
                    if 0 < i + di < self.w - 1 and 0 < j + dj < self.h - 1 and self.g[j + dj][i + di] == "#":
                        self.g[j + dj][i + di] = wall

    def blob(self, cx, cy, rx, ry, wall=None, floor=None, sky=False, ht=None, roof=None):
        """A natural cave or clearing: an ellipse with a wobbly edge."""
        k = [self.rng.uniform(-0.18, 0.18) for _ in range(6)]
        cells = []
        for j in range(max(1, int(cy - ry - 2)), min(self.h - 1, int(cy + ry + 3))):
            for i in range(max(1, int(cx - rx - 2)), min(self.w - 1, int(cx + rx + 3))):
                dx, dy = (i - cx) / rx, (j - cy) / ry
                a = math.atan2(dy, dx)
                edge = 1 + k[0] * math.sin(2 * a + k[1] * 9) + k[2] * math.sin(3 * a + k[3] * 9) + k[4] * math.sin(5 * a + k[5] * 9)
                if dx * dx + dy * dy < edge * edge:
                    self._mark(i, j, floor, sky, ht); cells.append((i, j))
        if wall: self._ring(cells, wall)
        self._raise(cells, roof, sky, 2 * min(rx, ry))
        return self

    def room(self, x, y, w, h, wall=None, floor=None, sky=False, ht=None, roof=None):
        for j in range(y, y + h):
            for i in range(x, x + w):
                self._mark(i, j, floor, sky, ht)
        self._raise([(i, j) for j in range(y, y + h) for i in range(x, x + w)], roof, sky, min(w, h))
        if wall:  # retexture the rock ring around the room
            for j in range(y - 1, y + h + 1):
                for i in range(x - 1, x + w + 1):
                    if self.g[j][i] == "#":
                        self.g[j][i] = wall
        return self

    def hall(self, pts, width=2, floor=None, sky=False, ht=None, roof=None):
        cells = []
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            assert x0 == x1 or y0 == y1, f"{self.name}: hall {pts} not axis-aligned"
            for j in range(min(y0, y1), max(y0, y1) + 1):
                for i in range(min(x0, x1), max(x0, x1) + 1):
                    for k in range(width):
                        c = (i + k, j) if x0 == x1 else (i, j + k)
                        self._mark(*c, floor, sky, ht); cells.append(c)
        if roof or sky: self._raise(cells, roof or 1, sky, 0)
        return self

    def stairs(self, x, y, w, h, frm, to, along="x", floor=None, sky=False, roof=None):
        """A flight of steps over a rectangle: height goes frm → to (eighths) across it, one
        step per cell along `along` ("x" = west→east, "y" = north→south), at most 2 per step."""
        n = (w if along == "x" else h) - 1
        for j in range(y, y + h):
            for i in range(x, x + w):
                k = (i - x) if along == "x" else (j - y)
                self._mark(i, j, floor, sky, round(frm + (to - frm) * k / n) if n else to)
        assert n == 0 or abs(to - frm) / n <= 2, f"{self.name}: stairs at {(x, y)} too steep"
        if roof or sky: self._raise([(i, j) for j in range(y, y + h) for i in range(x, x + w)], roof or 1, sky, 0)
        return self

    def secret(self, x, y, look=None):
        """A secret wall: walk into it and it slides open. Looks like stone with a small banana carved
        in it, unless `look` names another wall (W waterfall, V vines, …): then the place is the hint."""
        self.g[y][x] = "S"
        if look: self.looks[(x, y)] = look
        return self

    def eye(self, x, y):
        """A monke eye carved in a wall (O): shoot it and every sealed wall (U) within EYE_REACH opens."""
        self.g[y][x] = "O"
        return self

    def seal(self, *cells):
        for x, y in cells: self.g[y][x] = "U"
        return self

    def lift(self, x, y, w, h, ht):
        """Set the floor height of a rectangle without carving: walls, crates and things stay."""
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.ht[j][i] = ht
        return self

    def ramp(self, x, y, w, h, frm, to, along="x"):
        """Steps over a rectangle without carving (see stairs)."""
        n = (w if along == "x" else h) - 1
        assert n == 0 or abs(to - frm) / n <= 2, f"{self.name}: ramp at {(x, y)} too steep"
        for j in range(y, y + h):
            for i in range(x, x + w):
                k = (i - x) if along == "x" else (j - y)
                self.ht[j][i] = round(frm + (to - frm) * k / n) if n else to
        return self

    def scatter(self, x, y, w, h, spec, quiet=None):
        """Place things on free floor inside a rectangle, seeded: spec like "J3 c4 q2 h1".
        Never within 2 cells of a door (nothing blocks or camps a doorway) and, for enemies, never within
        `quiet` = (px, py, r) of a spot that should stay calm (the start)."""
        near_door = lambda i, j: any(self.g[jj][ii] in "d789D" for jj in range(max(0, j - 2), min(self.h, j + 3)) for ii in range(max(0, i - 2), min(self.w, i + 3)))
        cells = [(i, j) for j in range(y, y + h) for i in range(x, x + w)
                 if 0 < i < self.w - 1 and 0 < j < self.h - 1 and self.g[j][i] == "." and not near_door(i, j)]
        self.rng.shuffle(cells)
        for item in spec.split():
            ch, k = item[0], int(item[1:] or 1)
            for _ in range(k):
                for at, (i, j) in enumerate(cells):
                    if ch in FOE_CH and quiet and math.dist((i, j), quiet[:2]) < quiet[2]: continue
                    self.g[j][i] = ch; cells.pop(at); break
                else:
                    raise AssertionError(f"{self.name}: no room for {ch} in {(x, y, w, h)}")
        return self

    def put(self, ch, *cells):
        for x, y in cells:
            self.g[y][x] = ch
        return self

    def rows(self):
        # A secret or sealed wall (or the exit) is walked through: its floor is the lowest beside it.
        for j in range(1, self.h - 1):
            for i in range(1, self.w - 1):
                if self.g[j][i] in "SUD":
                    hs = [self.ht[j + dj][i + di] for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)) if self.carved[j + dj][i + di]]
                    if hs: self.ht[j][i] = min(hs)
                    self.roof[j][i] = max([self.roof[j + dj][i + di] for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)) if self.carved[j + dj][i + di]] or [1])
                    self.carved[j][i] = True
        # A sealed wall or an eye wears the wall around it (a plain stone stripe in a wall of carved
        # heads would give the seal away).
        for j in range(1, self.h - 1):
            for i in range(1, self.w - 1):
                if self.g[j][i] in "UOD" and (i, j) not in self.looks:
                    near = [self.g[j + dj][i + di] for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                    near = [c for c in near if c not in FLOORISH and c not in "SUOd789D.YFM"]
                    if near:
                        top = max(set(near), key=near.count)
                        if top != "#": self.looks[(i, j)] = top
        for i in range(self.w):
            for j in (0, self.h - 1):
                if self.g[j][i] in FLOORISH: self.g[j][i] = "#"
        for j in range(self.h):
            for i in (0, self.w - 1):
                if self.g[j][i] in FLOORISH: self.g[j][i] = "#"
        return ["".join(r) for r in self.g]

    def check(self):
        rows = self.rows()
        find = lambda ch: [(i, j) for j, r in enumerate(rows) for i, c in enumerate(r) if c == ch]
        starts, exits = find("P"), find("D")
        assert len(starts) == 1 and len(exits) == 1, f"{self.name}: need one P and one D"
        badges = sorted({c for r in rows for c in r if c in "123"})
        for d, b in DOOR_OF.items():
            if find(d): assert b in badges, f"{self.name}: door {d} but no badge {b}"

        ht = self.ht
        def reach(have, secrets=True):
            seen, q = {starts[0]}, deque([starts[0]])
            while q:
                x, y = q.popleft()
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    c = rows[ny][nx]
                    ok = (c in FLOORISH or c == "d" or (secrets and c in "SU") or (c in DOOR_OF and DOOR_OF[c] in have)) and ht[ny][nx] - ht[y][x] <= 2
                    if c == "D": seen.add((nx, ny))
                    if ok and (nx, ny) not in seen:
                        seen.add((nx, ny)); q.append((nx, ny))
            return seen

        have = set()
        for b in badges:
            assert set(find(b)) & reach(have), f"{self.name}: badge {b} unreachable with {sorted(have)}"
            assert exits[0] not in reach(have), f"{self.name}: exit reachable before badge {b}"
            have.add(b)
        assert exits[0] in reach(have), f"{self.name}: exit unreachable with every badge"
        floor = reach(have)
        # No traps: from every floor you can reach, the exit is still reachable (steps count).
        walk = lambda c: c in FLOORISH or c in "SUdD" or c in DOOR_OF
        back, q = {exits[0]}, deque([exits[0]])
        while q:
            x, y = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if (nx, ny) not in back and walk(rows[ny][nx]) and ht[y][x] - ht[ny][nx] <= 2:
                    back.add((nx, ny)); q.append((nx, ny))
        trapped = [p for p in floor if p not in back]
        assert not trapped, f"{self.name}: no way back out from {sorted(trapped)[:5]}"
        # v14: and back to the start from everywhere (no one-way areas: you can always go back for what
        # you missed), and a secret's closet opens only through its secret.
        home, q = {starts[0]}, deque([starts[0]])
        while q:
            x, y = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if (nx, ny) not in home and (nx, ny) in floor and ht[y][x] - ht[ny][nx] <= 2:
                    home.add((nx, ny)); q.append((nx, ny))
        oneway = [p for p in floor if p not in home and rows[p[1]][p[0]] != "D"]
        assert not oneway, f"{self.name}: can't walk back to the start from {sorted(oneway)[:5]} ({len(oneway)} cells)"
        closed = reach(have, secrets=False)
        for x, y in find("S") + find("U"):
            behind = [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (x + dx, y + dy) in floor and (x + dx, y + dy) not in closed]
            assert behind, f"{self.name}: secret at {(x, y)} has no closet of its own (reachable without it)"
        # Floors go down to 4 walls below 0 and up to where the eye (half a wall over the floor) still
        # clears the ceiling with an eighth to spare.
        bad = [(i, j) for j in range(self.h) for i in range(self.w) if rows[j][i] in FLOORISH and not -32 <= ht[j][i] <= self.roof[j][i] * 8 - 5]
        assert not bad, f"{self.name}: floor height out of range (or too close to the ceiling) at {[(i, j, ht[j][i], self.roof[j][i]) for i, j in bad[:5]]}"
        # Monke eyes: each can be shot from floor in front of it and opens something; each seal has an eye.
        EYE = 10
        for x, y in find("O"):
            assert any((x + dx, y + dy) in floor for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))), f"{self.name}: eye at {(x, y)} can't be shot from the floor"
            assert any(max(abs(u - x), abs(v - y)) <= EYE for u, v in find("U")), f"{self.name}: eye at {(x, y)} opens nothing"
        for u, v in find("U"):
            n = sum(max(abs(u - x), abs(v - y)) <= EYE for x, y in find("O"))
            assert n == 1, f"{self.name}: seal at {(u, v)} is in reach of {n} eyes (needs exactly one)"
        stray = [(i, j, rows[j][i]) for j, r in enumerate(rows) for i, c in enumerate(r)
                 if c in THINGS and (i, j) not in floor]
        assert not stray, f"{self.name}: things off the reachable floor {stray[:5]}"
        # Doors need a wall on both sides of the doorway, and nothing may block one.
        for x, y in find("d") + [p for d in DOOR_OF for p in find(d)]:
            wall = lambda c: c not in FLOORISH and c not in "dYF"
            assert (wall(rows[y][x - 1]) and wall(rows[y][x + 1])) or (wall(rows[y - 1][x]) and wall(rows[y + 1][x])), f"{self.name}: door at {(x, y)} has no frame"
        for x, y in find("S"):
            open_n = [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if rows[y + dy][x + dx] in FLOORISH or rows[y + dy][x + dx] in "YFM"]
            assert len(open_n) >= 2, f"{self.name}: secret at {(x, y)} doesn't join floor to a closet"
        for x, y in find("Y") + find("F") + find("M"):
            assert any(rows[y + dy][x + dx] in FLOORISH for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))), f"{self.name}: decor at {(x, y)} is buried in rock"
        count = lambda s: sum(r.count(ch) for r in rows for ch in s)
        return {"enemies": count(FOE_CH), "health": count("hH"), "ammo": count("q") * 10 + count("Q") * 40,
                "bananas": count("b"), "idols": count("I"), "secrets": count("S") + count("O"), "floor": len(floor)}

    def level(self):
        lv = {"name": self.name}
        if self.boss: lv["boss"] = self.boss
        if self.theme: lv["theme"] = self.theme
        if self.par: lv["par"] = self.par
        if getattr(self, "face", None) is not None: lv["face"] = self.face
        if self.looks: lv["looks"] = [[x, y, ch] for (x, y), ch in sorted(self.looks.items())]
        lv.update(getattr(self, "extra", {}))
        lv["rows"] = self.rows()
        if any(any(r) for r in self.ht):
            lv["height"] = ["".join("." if k == 0 else chr(105 + k) for k in r) for r in self.ht]
        if any(r > 1 for row in self.roof for r in row):
            # Rock carries no ceiling; a prop (a wall letter on carved floor: crate, stall, pillar) keeps
            # its room's, so the renderer can draw a crate as a block under it.
            lv["roof"] = ["".join(str(self.roof[j][i]) if self.carved[j][i] and self.roof[j][i] > 1 else "." for i in range(self.w)) for j in range(self.h)]
        if self.theme:
            lv["floor"] = ["".join(r) for r in self.fl]
            lv["ceil"] = ["".join(r) for r in self.sky]
        return lv


WALLISH = lambda ch: ch not in FLOORISH and ch not in "SUOodD789YFM"


def mix_secrets(c, eyes=(1, 4), lookalike=(2, 5)):
    """Caves 3–10 (2026-12-04, v12): their closets stay where they are, but not every secret is a wall
    with a banana carved in it any more. Taken in map order: `eyes` become sealed walls opened by a
    monke eye on a wall of the room in front (within sight of the seal, 3–9 cells away), `lookalike`
    become walls identical to the wall around them with only a faint glow at their foot; the rest stay
    banana walls."""
    rows = c.g
    secrets = sorted(((x, y) for y in range(c.h) for x in range(c.w) if rows[y][x] == "S"), key=lambda p: (p[1], p[0]))
    flr = lambda x, y: rows[y][x] in FLOORISH
    openness = lambda x, y: sum(flr(x + i, y + j) for j in range(-2, 3) for i in range(-2, 3) if 0 < x + i < c.w - 1 and 0 < y + j < c.h - 1)
    def sight(a, b):
        n = max(abs(b[0] - a[0]), abs(b[1] - a[1])) * 3 or 1
        return all(flr(round(a[0] + (b[0] - a[0]) * t / n), round(a[1] + (b[1] - a[1]) * t / n)) for t in range(n + 1))
    seals = []
    for k, (sx, sy) in enumerate(secrets):
        if k in eyes:
            front = max(((sx + dx, sy + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if flr(sx + dx, sy + dy)), key=lambda p: openness(*p))
            best = None
            for y in range(max(1, sy - 9), min(c.h - 1, sy + 10)):
                for x in range(max(1, sx - 9), min(c.w - 1, sx + 10)):
                    d = max(abs(x - sx), abs(y - sy))
                    if d < 3 or not WALLISH(rows[y][x]) or any(max(abs(x - u), abs(y - v)) <= 10 for u, v in seals): continue
                    if any(rows[y + j][x + i] in "d789DSUO" for j in (-1, 0, 1) for i in (-1, 0, 1)): continue
                    for e in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                        if flr(*e) and openness(*e) >= 12 and sight(e, front):
                            score = (d, openness(*e), -x, -y)
                            if not best or score > best[0]: best = (score, x, y)
            assert best, f"{c.name}: no wall for the eye of the secret at {(sx, sy)}"
            rows[sy][sx] = "U"; seals.append((sx, sy)); rows[best[2]][best[1]] = "O"
        elif k in lookalike:
            near = [rows[sy + j][sx + i] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)) if WALLISH(rows[sy + j][sx + i])]
            c.looks[(sx, sy)] = max(set(near), key=near.count) if near else "#"
    return c


def no_bananas(c):
    """v14 (owner 2026-12-05): no secret wall carries the old banana mark any more (a plain stone patch
    in a wall of carved heads gave it away from across the room). Every secret wall without a look of
    its own becomes a lookalike of the wall around it: only the faint glow at its foot gives it away."""
    for y in range(c.h):
        for x in range(c.w):
            if c.g[y][x] == "S" and (x, y) not in c.looks:
                near = [c.g[y + j][x + i] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)) if WALLISH(c.g[y + j][x + i])]
                c.looks[(x, y)] = max(sorted(set(near)), key=near.count) if near else "#"
    return c


def lost_temple():
    """Cave 1: the lost Monke temple (rebuilt 2026-12-04, v12). Learn the game; Big Tech is digging in.

    You start on a sunlit cliff over a river gorge: the temple's carved front is across the water, the
    waterfall roars on the right, and an idol glints on a ledge at the top of the falls. Walk the
    ledge path down, or just drop (faster). The great hall is the landmark: five walls tall, a shaft of
    sun in the middle, pillars of carved monke heads, a gallery along one side and a giant monke face
    on the far wall with one glowing eye. The blue gate is on the dais; the badge is down in the
    flooded crypt, and the crypt's stairwell climbs back up to the gallery, so you come out above the
    hall's fight. Six secrets, four kinds: behind the waterfall, a vine curtain (to the top of the
    falls), the monke eye (shoot it), and three stone walls with a banana carved in them."""
    c = Cave("LOST TEMPLE", 60, 60, theme="jungle", par=160, seed=7)
    c.face = 0  # look east over the gorge

    # 1. The cliff (start) and the gorge below it, two walls down, with the river and the falls.
    c.blob(27, 50, 10.5, 6.5, wall="V", floor="g", sky=True, ht=-16)        # the gorge
    c.room(33, 45, 6, 10, floor="g", sky=True, ht=-16)                      # its east end, flat to the falls
    c.room(17, 51, 22, 3, floor="w", sky=True, ht=-18)                      # the river, a step lower
    c.blob(8, 50, 6, 4.5, wall="V", floor="g", sky=True, ht=0)              # the cliff top
    c.room(13, 43, 5, 10, floor="g", sky=True, ht=0)                        # the cliff lip
    c.stairs(18, 43, 12, 2, 0, -16, along="x", floor="s", sky=True)         # the ledge path down
    c.put("W", *[(39, y) for y in range(45, 56)])                           # the falls, five walls tall
    c.room(40, 48, 4, 5, floor="s", ht=-16, roof=2).secret(39, 50, look="W")  # secret 1: behind the falls
    for x in range(33, 39): c.fl[50][x] = "s"                               # stepping stones to it

    # 2. The temple stair and the courtyard in front of the carved temple front.
    c.stairs(30, 33, 4, 11, 0, -16, along="y", floor="s", sky=True)
    c.room(18, 24, 21, 9, wall="T", floor="s", sky=True)
    c.hall([(28, 22), (28, 23)], width=1).put("d", (28, 23))
    # secret 2: a panel in the courtyard's east wall (it matches the carved heads around it), a tunnel to the top of the falls
    c.secret(39, 30).hall([(40, 30), (41, 30), (41, 45), (39, 45)], width=1, floor="m")
    c.room(35, 44, 4, 3, floor="s", sky=True, ht=0)

    # 3. The antechamber and the great hall.
    c.room(25, 19, 7, 3, floor="s", roof=2)
    c.hall([(27, 18), (29, 18)], width=1, roof=2)
    c.room(15, 4, 25, 14, floor="s", roof=5)
    c.room(25, 9, 5, 4, floor="s", sky="lit", roof=5)                        # the sun shaft
    for x in range(15, 40): c.g[3][x] = "T"                                 # the giant face wall
    c.put("T", (19, 7), (19, 13), (35, 7), (35, 13), (23, 10), (31, 10))   # pillars of carved heads
    c.lift(35, 5, 5, 7, 2).lift(36, 6, 3, 5, 3)                             # the dais, east end (2-high rim)
    c.hall([(40, 8), (41, 8)], width=1).put("7", (40, 8))                   # the blue gate
    c.eye(22, 3).room(26, 1, 4, 2, floor="s", roof=2).seal((27, 3), (28, 3))  # secret 3: the eye
    c.lift(15, 4, 3, 8, 12)                                                 # the gallery, 1½ walls up
    c.room(15, 1, 3, 2, floor="s", ht=12, roof=3).secret(16, 3)             # secret 4: gallery nook

    # 4. West: the flooded crypt (badge on the altar island), the pit, the stairwell to the gallery.
    c.hall([(13, 15), (14, 15)], width=1).put("d", (14, 15))
    c.room(2, 13, 11, 15, wall="V", floor="w", ht=-4, roof=2)
    c.stairs(10, 14, 3, 3, -4, 0, along="x", floor="s", roof=2)
    c.room(5, 19, 3, 3, floor="s", ht=-2, roof=2)                           # the altar island
    c.room(9, 24, 3, 3, floor="m", ht=-12, roof=2)                          # the pit
    c.stairs(8, 23, 4, 1, -4, -10, along="x", floor="s", roof=2)
    c.room(9, 28, 3, 2, floor="m", ht=-12, roof=2).secret(10, 27)           # secret 5: under the crypt
    c.put("V", (9, 27), (11, 27))                                           # (v14: the crypt floor ran into the nook)
    c.stairs(5, 4, 2, 9, 12, -4, along="y", floor="s", roof=3)              # the stairwell
    c.hall([(7, 4), (14, 4)], width=1, floor="s", ht=12, roof=3)

    # 5. Behind the blue gate: the sanctum, then Big Tech's dig site and the shaft out.
    c.room(42, 4, 8, 9, wall="T", floor="s", roof=3)
    c.hall([(46, 13), (46, 17)], width=1).put("d", (46, 14))
    c.blob(50, 24, 7, 8, floor="m", roof=3)
    c.put("B", (46, 20), (47, 20), (46, 21), (53, 19), (54, 19), (54, 20), (49, 27), (50, 27), (51, 27), (55, 26))
    c.hall([(55, 19), (55, 9)], width=2, floor="m", roof=2)
    c.room(52, 3, 5, 6, floor="m", sky=True)
    c.put("D", (54, 2))
    c.room(49, 14, 3, 2, floor="m", roof=2).secret(50, 16)                 # secret 6: Big Tech's stash

    # Start: a battery and a banana, nobody close.
    c.put("P", (6, 50)).put("q", (9, 47)).put("b", (11, 52))
    c.put("Y", (4, 47), (5, 54), (12, 46), (19, 25), (37, 25), (19, 31), (36, 31), (16, 46), (22, 55), (34, 55))
    c.put("F", (25, 19), (31, 19), (16, 5), (39, 5), (16, 16), (39, 16), (42, 4), (49, 4), (42, 12), (49, 12),
          (3, 14), (11, 26), (6, 5), (44, 22), (56, 17), (40, 31))
    c.put("M", (9, 25), (11, 26), (3, 26), (6, 16), (10, 29))
    c.g[26][11] = "."; c.put("M", (11, 25))
    # Secrets' prizes.
    c.put("I", (42, 50)).put("Q", (41, 49)).put("b", (43, 51))             # behind the falls
    c.put("I", (37, 45)).put("H", (35, 45))                                # top of the falls
    c.put("I", (27, 1)).put("Q", (28, 2)).put("H", (29, 1))                # the eye's alcove
    c.put("I", (16, 1)).put("q", (15, 2), (17, 2))                         # gallery nook
    c.put("I", (10, 28)).put("Q", (9, 29))                                 # under the crypt
    c.put("I", (50, 14)).put("H", (49, 15)).put("Q", (51, 15))             # Big Tech's stash

    # Enemies (v13, owner 2026-12-04: "cave 1 seems too hard"): 51 → 29, the first cave teaches the game.
    # Gorge: the first fight across the river, cookies and one jeet.
    c.put("c", (24, 47), (28, 47), (31, 55)).put("J", (33, 47))
    c.put("q", (19, 47), (29, 55)).put("h", (36, 48)).put("b", (24, 50))
    # Courtyard: jeets among the ruins.
    c.put("J", (22, 27), (34, 26), (31, 29)).put("c", (28, 26))
    c.put("q", (19, 28), (37, 29)).put("h", (33, 31)).put("b", (28, 30))
    # Antechamber: quiet. Great hall: the big fight, one jeet up on the gallery.
    c.put("q", (26, 20)).put("b", (30, 20)).put("h", (28, 20))
    c.put("J", (21, 6), (33, 9), (37, 15)).put("G", (30, 6)).put("n", (27, 11))
    c.put("c", (32, 14), (25, 6)).put("J", (16, 6))
    c.put("q", (18, 16), (38, 13)).put("h", (34, 16), (20, 16)).put("b", (27, 7))
    # Crypt: bats over the water; the badge on the island.
    c.put("1", (6, 20)).put("n", (4, 15), (4, 24)).put("G", (8, 21))
    c.put("q", (7, 15), (3, 22)).put("h", (5, 26)).put("b", (6, 22))
    c.put("q", (5, 9)).put("h", (6, 7))                                    # the stairwell
    # Sanctum and dig site: Big Tech's front line.
    c.put("J", (44, 6), (48, 9)).put("c", (43, 9))
    c.put("h", (49, 6)).put("q", (43, 5)).put("b", (48, 11))
    c.put("J", (47, 23), (55, 23), (49, 30)).put("G", (52, 25))
    c.put("c", (51, 21), (50, 29))
    c.put("H", (56, 24)).put("q", (45, 23), (53, 29)).put("b", (51, 24)).put("h", (46, 18))
    c.put("J", (55, 11)).put("q", (53, 7))
    return c


def paper_hands_alley():
    """Cave 2: the buried trading town where paper hands panic-sold (rebuilt 2026-12-04, v12).

    You drop into a dark tunnel and come out on a balcony over the Market Cavern: a sinkhole open to
    the sky, five walls deep, stalls and crates on its floor, both locked gates in view. The blue badge
    is on the safe in the Order Book Vault. The blue gate opens the Exchange: you come in on a ring
    around a trading pit two walls deep (pop-up ads shoot from the ring). Under the pit, the bagholder
    cellars lead to the flooded Rug Pit, where the pink badge sits on an island; a long stair climbs
    back to a ledge over the market (you can drop off it, not climb onto it, so the blue badge can't be
    skipped). The pink gate opens Bear Canyon, terraces stepping down to the bear's den. Seven secrets:
    a vine curtain (to a perch over the market), two monke eyes, a waterfall, three banana walls."""
    c = Cave("PAPER HANDS ALLEY", 60, 60, theme="jungle", boss="bear", par=220, seed=23)
    c.face = 0  # look east down the tunnel

    # 1. The drop and the tunnel to the balcony.
    c.blob(6, 5, 3.5, 2.5, floor="m")
    c.room(5, 9, 3, 2, floor="m").secret(6, 8)                                # secret 1: under the rope
    c.hall([(10, 5), (16, 5)], floor="m")

    # 2. The Market Cavern (hub), the balcony you arrive on, the stair down, the perch.
    c.blob(30, 14, 12.5, 9, wall="V", floor="g", sky="lit", ht=-8, roof=4)
    c.room(18, 7, 14, 4, floor="g", sky="lit", ht=-8, roof=4)                  # the market under it
    c.room(16, 4, 9, 3, floor="s", sky="lit", ht=0, roof=4)                    # the balcony
    c.stairs(16, 7, 2, 7, 0, -8, along="y", floor="s", sky="lit", roof=4)      # the stair down
    c.secret(20, 3).hall([(20, 2), (40, 2)], width=1, floor="m", ht=0)  # secret 2: a panel in the balcony wall (matches the wall around it)
    c.room(38, 3, 6, 4, floor="s", sky="lit", ht=0, roof=4)                    # ... to the whale's perch
    c.put("C", (23, 11), (24, 11), (25, 11), (34, 11), (35, 11), (36, 11), (23, 17), (24, 17), (34, 17), (35, 17))
    c.put("B", (28, 8), (29, 8), (28, 9), (31, 19), (32, 19), (20, 15), (40, 15), (40, 16))
    c.lift(27, 12, 6, 4, -6)                                                  # the raised plaza

    # 3. West: the Order Book Vault (blue badge on the safe) and its eye.
    c.hall([(14, 18), (21, 18)], width=1, ht=-8).put("d", (15, 18))
    c.room(3, 14, 11, 12, wall="C", floor="s", ht=-8, roof=3)
    c.lift(7, 15, 5, 5, -6).lift(8, 16, 3, 3, -4)                             # the safe
    c.eye(6, 13).room(9, 10, 3, 3, floor="s", ht=-8, roof=2).seal((10, 13))  # secret 3: the dark pool

    # 4. East: the Exchange behind the blue gate: a ring around the trading pit.
    c.hall([(43, 14), (45, 14)], width=1, ht=-8).put("7", (44, 14))
    c.room(46, 4, 12, 19, wall="C", floor="s", ht=-8, roof=3)
    c.room(48, 6, 8, 15, floor="s", ht=-24, roof=3)                           # the pit
    c.stairs(52, 6, 2, 8, -10, -24, along="y", floor="s", roof=3)

    # 5. Under the pit: the bagholder cellars and the Rug Pit (pink badge), the climb back.
    c.hall([(52, 21), (52, 26)], width=2, floor="m", ht=-24, roof=2)
    c.blob(50, 30, 5.5, 4, floor="m", ht=-24, roof=2)
    c.room(57, 29, 2, 3, floor="m", ht=-24, roof=2).secret(56, 30)           # secret 4: dumped bags
    c.put("#", (56, 31))                                                    # (v14: the cellar ran into the nook)
    c.room(31, 30, 14, 12, wall="V", floor="w", ht=-26, roof=3)
    c.hall([(44, 31), (46, 31)], width=2, floor="m", ht=-24, roof=2)
    c.room(36, 34, 3, 3, floor="s", ht=-24, roof=3)                           # the island
    c.put("W", *[(x, 42) for x in range(32, 44)])
    c.room(36, 43, 5, 3, floor="s", ht=-26, roof=2).secret(38, 42, look="W")  # secret 5: behind the falls
    c.stairs(30, 25, 1, 10, -7, -25, along="y", floor="s", roof=3)            # the climb back
    c.room(30, 22, 1, 3, floor="s", ht=-5, roof=4)                            # ... to a ledge (drop only)

    # 6. South-west: the pink gate, Bear Canyon's terraces, the bear's den and the exit.
    c.hall([(23, 22), (19, 22), (19, 30)], width=1, ht=-8).put("8", (19, 25))
    c.blob(14, 36, 9, 8, wall="V", floor="g", sky=True, ht=-8, roof=3)
    c.lift(5, 34, 19, 5, -14).lift(5, 39, 19, 6, -20)                         # the terraces
    c.ramp(9, 31, 3, 4, -8, -14, along="y").ramp(9, 37, 3, 4, -14, -20, along="y")  # steps back up (v14: the canyon was one-way)
    c.room(3, 33, 3, 3, floor="g", ht=-14, roof=2).secret(6, 34)             # secret 6: the spring
    c.put("V", (6, 35))                                                     # (v14: the terrace ran into the nook)
    c.hall([(14, 44), (14, 46)], width=1, ht=-20).put("d", (14, 45))
    c.room(5, 46, 20, 11, wall="T", floor="m", ht=-20, roof=4)
    c.lift(10, 47, 9, 2, -18)                                                 # the bear's dais
    c.eye(8, 45).room(2, 49, 2, 4, floor="m", ht=-20, roof=2).seal((4, 50), (4, 51))  # secret 7
    c.put("D", (14, 57))

    # Start: a battery and a banana, nobody close.
    c.put("P", (6, 5)).put("q", (8, 6)).put("b", (4, 4))
    c.put("F", (3, 6), (13, 6), (16, 4), (23, 4), (3, 14), (13, 14), (3, 25), (13, 25), (46, 4), (57, 4), (46, 22), (57, 22),
          (5, 46), (24, 46), (5, 56), (24, 56), (49, 27), (51, 33))
    c.put("Y", (21, 9), (38, 9), (22, 20), (37, 21), (8, 30), (20, 31), (7, 41), (21, 42))
    c.put("M", (33, 31), (43, 31), (32, 40), (43, 40), (37, 33), (47, 30), (54, 28))
    # Secrets' prizes.
    c.put("I", (6, 10)).put("q", (5, 9))                                     # under the rope
    c.put("I", (41, 4)).put("H", (39, 4)).put("b", (42, 5))                  # the whale's perch
    c.put("I", (10, 11)).put("Q", (9, 10)).put("b", (11, 10))                # the dark pool
    c.put("I", (57, 30)).put("Q", (58, 31))                                  # dumped bags
    c.put("I", (38, 44)).put("H", (36, 44)).put("q", (40, 43))               # behind the falls
    c.put("I", (3, 34)).put("Q", (4, 35))                                    # the spring
    c.put("H", (2, 50)).put("Q", (3, 52)).put("I", (2, 52))                  # behind the bear

    # Market: the first real fight; jeets behind the stalls.
    c.put("J", (22, 9), (37, 8), (26, 19), (35, 19), (30, 10)).put("G", (33, 14))
    c.put("c", (25, 14), (26, 15), (36, 14), (37, 13)).put("n", (30, 7), (21, 13))
    c.put("q", (22, 14), (41, 12), (29, 16)).put("h", (24, 20)).put("b", (30, 13), (38, 18))
    # Vault: the blue badge on the safe, ads on guard.
    c.put("1", (9, 17)).put("a", (4, 15), (12, 24)).put("J", (5, 22), (11, 21), (6, 18)).put("G", (12, 16))
    c.put("c", (8, 23), (9, 24)).put("q", (4, 24)).put("h", (12, 19)).put("b", (6, 20))
    # Exchange: ads on the ring, jeets and goblins in the pit.
    c.put("a", (47, 5), (56, 12)).put("J", (56, 5))
    c.put("J", (49, 9), (54, 17), (55, 8)).put("G", (49, 15)).put("c", (51, 16), (52, 17)).put("n", (52, 10))
    c.put("q", (57, 8), (49, 19)).put("Q", (55, 19)).put("h", (57, 20), (47, 9), (50, 12)).put("b", (51, 7))  # v17: health down in the pit
    # Cellars: bats in the dark. Rug Pit: the pink badge on the island.
    c.put("n", (47, 29), (53, 31), (50, 33)).put("G", (46, 31)).put("J", (52, 28), (54, 32)).put("c", (49, 31), (50, 31))
    c.put("q", (48, 33)).put("h", (55, 29)).put("b", (51, 29))
    c.put("2", (37, 35)).put("G", (33, 33), (42, 38)).put("n", (35, 39), (41, 32)).put("J", (40, 36))
    c.put("h", (32, 38)).put("q", (43, 34), (31, 31)).put("b", (36, 36))
    # Canyon: ads up on the terraces, jeets below. Den: the bear and its jeets.
    c.put("a", (8, 31), (18, 30), (12, 36)).put("J", (9, 36), (17, 37), (10, 42), (18, 41)).put("c", (12, 40), (13, 40), (15, 42))
    c.put("H", (20, 36)).put("q", (7, 33), (16, 43)).put("Q", (15, 33), (21, 39)).put("b", (13, 32))
    c.put("X", (14, 51)).put("J", (7, 48), (22, 48), (19, 54)).put("c", (9, 54), (10, 54))
    c.put("h", (23, 55), (6, 55)).put("Q", (23, 51)).put("q", (6, 50), (20, 50))
    return c


def data_center():
    """Cave 3: Big Tech's data center, dug in under the jungle: rows of servers holding
    everything they track about you. Harder than the alley: three badges, the first
    Gatekeepers (shield in front: flank them) and Algorithm Eyes (turrets that never
    move), cookie swarms in the server aisles, and less health per fight.

    Flow: the loading dock (dark, quiet) → the security lobby (lit hub: a Gatekeeper on
    the turnstiles, both coloured gates in view) → south, server hall A (rack aisles, Eyes
    at the aisle ends) and the tracking room off its west side with the blue badge → back
    up, the blue gate opens the cooling plant (coolant falls, fans, bats over the pool),
    pink badge on the catwalk → the pink gate drops into the cable vault (dark, goblins and
    Gatekeepers in the cable runs) → the ad auction room (lit, full of pop-up ads), gold
    badge → the gold gate opens the core, where four Eyes guard the exit lift to Big Tech
    HQ. Seven secrets, each a wall panel with a banana sticker on it."""
    c = Cave("DATA CENTER", 60, 60, theme="tech", par=270, seed=31)
    c.face = 0  # start looking east, down the dock to the lobby door

    # 1. Loading dock: dark, crates, nobody here. One way on.
    c.room(3, 3, 9, 7, floor="x")
    c.put("B", (8, 3), (9, 3), (9, 4), (3, 8), (4, 8), (11, 9))
    c.room(3, 11, 3, 2, floor="x").put("S", (4, 10))                        # secret 1: pallet stash
    c.hall([(12, 6), (17, 6)], width=1, floor="x").put("d", (14, 6))

    # 2. Security lobby (hub, light panels): turnstiles and a desk for cover.
    c.room(18, 2, 22, 14, floor="r", sky=True)
    c.put("C", (26, 6), (27, 6), (32, 6), (33, 6))                          # status screens
    c.put("B", (21, 11), (22, 11), (36, 11), (37, 11), (29, 9), (30, 9))
    c.room(14, 12, 3, 3, floor="r").put("S", (17, 13))                      # secret 2: lost & found
    c.hall([(40, 8), (45, 8)], width=1, floor="x").put("7", (41, 8))         # blue gate, east

    # 3. South: server hall A, rack rows make aisles; cold aisles between.
    c.hall([(24, 16), (24, 19)], width=1, floor="x").put("d", (24, 17))
    c.room(14, 20, 18, 14, floor="k")
    for y in (23, 27, 31):
        c.put("T", *[(x, y) for x in range(16, 22)], *[(x, y) for x in range(25, 30)])
    c.room(14, 35, 3, 2, floor="r").put("S", (15, 34))                      # secret 3: spare drives
    # The tracking room (west), the blue badge on the big screen.
    c.hall([(10, 27), (13, 27)], width=1, floor="x").put("d", (12, 27))
    c.room(3, 23, 7, 9, wall="C", floor="r", sky=True)

    # 4. Behind the blue gate: the cooling plant. Coolant falls, fans, a catwalk.
    c.room(46, 3, 12, 15, floor="x", sky=True)
    c.room(48, 7, 8, 8, floor="c", sky=True)                                # the coolant pool
    c.room(51, 9, 2, 4, floor="x", sky=True)                                # the catwalk island
    c.put("W", (48, 2), (49, 2), (54, 2), (55, 2)).put("V", (58, 5), (58, 9), (58, 13), (45, 15))
    c.room(54, 19, 3, 2, floor="x").put("S", (55, 18))                      # secret 4: valve room
    c.hall([(47, 18), (47, 24)], width=1, floor="x").put("8", (47, 20))      # pink gate, south

    # 5. Behind the pink gate: the cable vault. Dark, cable runs, goblins.
    c.room(43, 25, 14, 13, wall="Z", floor="x")
    c.put("Z", *[(x, 29) for x in range(45, 52)], *[(x, 33) for x in range(48, 55)], (45, 30), (54, 32))
    c.room(58, 30, 1, 3, floor="x").put("S", (57, 31))                      # secret 5: cable spool cache
    # The ad auction room (west of the vault, lit): gold badge on the auction block.
    c.hall([(42, 31), (42, 31)], width=1, floor="r").put("d", (42, 31))
    c.room(34, 26, 8, 9, wall="C", floor="r", sky=True)
    c.room(37, 23, 3, 2, floor="r").put("S", (38, 25))                      # secret 6: unsold ad slots
    c.hall([(38, 35), (38, 41)], width=1, floor="x").put("9", (38, 37))      # gold gate, south

    # 6. The core: the server core in the middle, Eyes on every side, the exit lift.
    c.room(18, 42, 30, 14, floor="k")
    c.put("T", *[(x, y) for x in range(30, 37) for y in (47, 51)], *[(x, y) for x in (30, 36) for y in range(48, 51)])
    c.room(13, 47, 3, 3, floor="r").put("S", (17, 48))                      # secret 7: backup tapes
    c.room(16, 48, 1, 1, floor="r")
    c.put("D", (33, 56))

    # Start: a battery, a banana, quiet.
    c.put("P", (5, 6)).put("q", (7, 8)).put("b", (10, 5))
    # Light: pylons in the dark rooms, cabinets and terminals for clutter.
    c.put("F", (12, 7), (18, 16), (14, 20), (31, 20), (14, 33), (31, 33), (43, 25), (56, 25), (43, 37), (56, 37),
          (18, 42), (47, 42), (18, 55), (47, 55), (25, 42), (41, 55))
    c.put("Y", (20, 2), (38, 2), (46, 17), (57, 3), (34, 34), (41, 26))
    c.put("M", (6, 4), (24, 4), (35, 14), (8, 30), (50, 4), (44, 27), (55, 35), (20, 44), (45, 53))
    # Secrets: idols in display cases, Seeker phones, big health.
    c.put("I", (4, 11)).put("q", (5, 12))
    c.put("I", (15, 13)).put("H", (14, 14))
    c.put("I", (15, 35)).put("Q", (16, 36))
    c.put("I", (55, 19)).put("H", (56, 20))
    c.put("I", (58, 30)).put("Q", (58, 32))
    c.put("I", (38, 23)).put("H", (37, 24))
    c.put("I", (14, 48)).put("Q", (13, 49))

    # Lobby: the first Gatekeeper on the turnstiles, an Eye over the desk, cookies.
    c.put("K", (29, 11)).put("J", (20, 4), (37, 4)).put("c", (25, 8), (26, 9)).put("n", (29, 5))
    c.put("q", (19, 14), (38, 14), (35, 13), (22, 6)).put("h", (38, 3), (24, 13)).put("b", (29, 14))
    # Server hall A: cookie swarms in the aisles, Eyes at the aisle ends, jeets.
    c.put("E", (31, 25)).put("c", (18, 21), (19, 21), (27, 25), (28, 25), (29, 26), (18, 29))
    c.put("J", (23, 22), (31, 21), (23, 29), (31, 30)).put("n", (24, 25), (20, 33)).put("G", (27, 32))
    c.put("q", (14, 21), (30, 29), (17, 33), (31, 22)).put("Q", (23, 32)).put("h", (14, 26), (16, 25)).put("b", (22, 25))
    # Tracking room: the blue badge, an Eye watching it, ads.
    c.put("1", (4, 27)).put("E", (6, 23)).put("a", (8, 25)).put("J", (5, 30)).put("h", (3, 31)).put("q", (9, 23), (3, 24))
    # Cooling plant: bats over the pool, jeets on the walkway, ads high up.
    c.put("2", (51, 10)).put("n", (49, 8), (54, 8), (50, 13)).put("a", (47, 4)).put("Q", (56, 16)).put("h", (57, 7))
    c.put("J", (46, 10), (52, 16)).put("h", (47, 16)).put("c", (53, 4), (54, 5))
    c.put("H", (57, 17)).put("q", (46, 4), (57, 11), (46, 14)).put("b", (52, 12))
    # Cable vault: goblins in the runs, Gatekeepers at the turns, bats in the dark.
    c.put("G", (46, 27), (53, 31), (47, 35)).put("K", (50, 31)).put("n", (52, 26), (44, 32)).put("h", (45, 36))
    c.put("J", (49, 27), (52, 35)).put("q", (56, 30)).put("c", (46, 31), (47, 31), (53, 34))
    c.put("q", (56, 26), (43, 34), (50, 36)).put("Q", (44, 26)).put("h", (49, 36)).put("b", (54, 30))
    # Ad auction: the gold badge, pop-up ads.
    # v17 (2026-12-29): most lost runs ended here, three ads and the Eye all firing at the door. Two ads,
    # no Eye (the core has four), crates either side of the block to hide behind, big health on the way in.
    c.put("3", (38, 30)).put("a", (35, 27), (40, 27)).put("q", (37, 28)).put("B", (39, 28), (39, 32))
    c.put("H", (43, 28)).put("J", (36, 30)).put("q", (41, 34), (34, 26), (34, 30)).put("h", (41, 29)).put("b", (37, 32))
    # The core: four Eyes round the server core, Gatekeepers, cookies, jeets.
    c.put("E", (29, 46), (37, 46), (29, 52), (37, 52)).put("K", (24, 48), (42, 49)).put("q", (33, 54), (41, 53))
    c.put("c", (20, 45), (21, 46), (45, 45), (44, 46)).put("J", (26, 44), (40, 44), (25, 53))
    c.put("n", (33, 44)).put("H", (20, 50)).put("G", (46, 50))
    c.put("H", (19, 43)).put("h", (46, 54)).put("q", (19, 54), (46, 43), (19, 47), (46, 47)).put("Q", (33, 45)).put("b", (27, 50))
    # Heights (2026-11-23): server hall A on a raised floor, the coolant pool sunk with the catwalk
    # island a step up, the cable vault down a step, the core on a raised ring.
    c.lift(14, 20, 18, 14, 2)
    c.lift(48, 7, 8, 8, -2).lift(51, 9, 2, 4, 0)
    c.lift(43, 25, 14, 13, -2).lift(57, 30, 2, 3, -2)
    c.lift(27, 44, 13, 11, 2)
    return c


def walled_garden():
    """Cave 4: the Walled Garden, Big Tech's spotless fenced-in paradise. Everything is free,
    except leaving. Harder than the data center: more Gatekeepers (it's their garden), Eyes
    covering long sightlines, ads in the mall, and the last fight is at the gate itself.

    Flow: the onboarding tunnel (quiet) → the Welcome Plaza (hub under the fake sky, a
    fountain in the middle, all three gates in view) → west, the hedge maze, blue badge in
    its heart → the blue gate opens the App Store mall (icon walls, kiosks, ads), pink badge
    in the Featured room → the pink gate opens the Terms & Conditions archive, one long
    winding corridor of fine print with Eyes at the turns, gold badge in the vault at the end
    → back through the plaza, the gold gate opens The Gate: a fenced courtyard, Gatekeepers
    in the gaps, the exit beyond. Seven secrets, each a white panel with a banana sticker."""
    c = Cave("WALLED GARDEN", 60, 60, theme="garden", par=300, seed=41)
    c.face = 270  # start looking north, up the tunnel to the plaza

    # 1. Onboarding tunnel: you squeeze in through a gap in the wall.
    c.room(27, 52, 6, 5, floor="p")
    c.room(24, 53, 2, 2, floor="p").put("S", (26, 54))                      # secret 1: the gap you came through
    c.hall([(30, 46), (30, 51)], width=1, floor="p").put("d", (30, 49))

    # 2. Welcome Plaza (hub, fake sky): fountain, lawns, lamp posts.
    c.room(20, 30, 20, 16, floor="p", sky=True)
    c.room(22, 32, 5, 4, floor="l", sky=True).room(33, 32, 5, 4, floor="l", sky=True)
    c.room(22, 40, 5, 4, floor="l", sky=True).room(33, 40, 5, 4, floor="l", sky=True)
    c.room(27, 36, 6, 4, floor="f", sky=True).put("W", (29, 37), (30, 37))   # the fountain
    c.room(41, 32, 2, 3, floor="p").put("S", (40, 33))                      # secret 2: lost-and-found

    # 3. West: the hedge maze, blue badge in its heart.
    c.room(3, 26, 14, 22, floor="l", sky=True)
    c.hall([(17, 38), (19, 38)], width=1, floor="l", sky=True)
    ring = lambda x0, y0, x1, y1: [(x, y) for x in range(x0, x1 + 1) for y in (y0, y1)] + [(x, y) for y in range(y0, y1 + 1) for x in (x0, x1)]
    c.put("V", *[q for q in ring(5, 28, 14, 45) if q not in ((5, 30), (5, 31), (14, 38))])
    c.put("V", *[q for q in ring(7, 31, 12, 42) if q not in ((12, 40), (12, 41))])
    c.put("V", (9, 35), (10, 35), (9, 38), (10, 38))
    c.room(6, 49, 3, 2, floor="l").put("S", (7, 48))                        # secret 3: the gardener's shed

    # 4. Behind the blue gate: the App Store mall. Icon walls, kiosks.
    c.hall([(30, 23), (30, 29)], width=1, floor="p").put("7", (30, 27))
    c.room(14, 10, 32, 13, floor="p")
    c.put("T", (18, 13), (18, 14), (18, 18), (18, 19), (24, 13), (24, 14), (24, 18), (24, 19),
          (36, 13), (36, 14), (36, 18), (36, 19), (42, 13), (42, 14), (42, 18), (42, 19))
    c.put("C", (30, 15), (30, 16), (31, 15), (31, 16))                      # the top-charts kiosk
    c.room(47, 11, 2, 2, floor="p").put("S", (46, 11))                      # secret 4: refunds desk
    # The Featured room (north), pink badge on the stage.
    c.hall([(25, 8), (25, 9)], width=1, floor="p").put("d", (25, 8))
    c.room(20, 3, 10, 5, wall="T", floor="e", sky=True)
    c.room(31, 4, 2, 2, floor="p").put("S", (30, 5))                        # secret 5: last year's apps

    # 5. Behind the pink gate: the Terms & Conditions archive. One long corridor of fine print.
    c.hall([(46, 16), (49, 16)], width=1, floor="p").put("8", (47, 16))
    c.hall([(50, 16), (50, 4), (56, 4), (56, 12), (53, 12), (53, 20), (57, 20), (57, 28), (51, 28), (51, 36), (56, 36)], width=2, floor="p")
    c.room(47, 31, 3, 3, floor="p").put("S", (50, 32))                      # secret 6: the clause nobody read
    # The vault of small print: the gold badge.
    c.hall([(55, 38), (55, 39)], width=1, floor="p").put("d", (55, 38))
    c.room(50, 40, 8, 6, wall="T", floor="p")

    # 6. Behind the gold gate: The Gate. A fenced courtyard, the exit beyond.
    c.hall([(40, 43), (44, 43), (44, 47)], width=1, floor="p").put("9", (44, 45))
    c.room(42, 48, 15, 9, floor="l", sky=True)
    c.put("Z", *[(x, 52) for x in range(42, 57) if x not in (46, 52)])
    c.room(38, 52, 3, 3, floor="l").put("S", (41, 53))                      # secret 7: the hole in the fence
    c.put("D", (49, 57))

    # Start: a battery, a banana, quiet.
    c.put("P", (29, 55)).put("q", (31, 53)).put("b", (28, 53))
    # Lamp posts (light), topiaries, flower beds.
    c.put("F", (20, 30), (39, 30), (20, 45), (39, 45), (14, 10), (45, 10), (14, 22), (45, 22), (50, 40), (57, 45), (42, 48), (56, 48))
    c.put("Y", (26, 31), (33, 31), (26, 44), (33, 44), (4, 27), (16, 47), (29, 21), (42, 56), (56, 56))
    c.put("M", (22, 35), (37, 35), (22, 43), (37, 43), (8, 33), (21, 4), (28, 4), (44, 50), (54, 50))
    # Secrets: idols, Seeker phones, big health.
    c.put("I", (24, 53)).put("Q", (25, 54))
    c.put("I", (41, 32)).put("H", (42, 34))
    c.put("I", (6, 49)).put("Q", (8, 50))
    c.put("I", (47, 11)).put("H", (48, 12))
    c.put("I", (31, 4)).put("Q", (32, 5))
    c.put("I", (47, 31)).put("H", (49, 33))
    c.put("I", (38, 52)).put("Q", (40, 54))

    # Plaza: a Gatekeeper by the fountain, an Eye watching the lawns, ads, cookies.
    c.put("K", (30, 41)).put("E", (30, 31)).put("a", (23, 38), (37, 38)).put("c", (24, 34), (25, 34), (35, 42), (36, 42))
    c.put("J", (21, 44), (38, 31)).put("n", (34, 37))
    c.put("q", (21, 31), (38, 44), (27, 41), (32, 44)).put("Q", (21, 41)).put("h", (21, 38), (38, 38)).put("b", (30, 34))
    # Hedge maze: cookies and bats in the paths, goblins at the dead ends.
    c.put("1", (9, 36)).put("c", (15, 30), (15, 31), (6, 44), (7, 44), (13, 43), (8, 32)).put("n", (4, 40), (11, 29), (10, 41))
    c.put("G", (4, 46), (13, 32)).put("J", (6, 37), (15, 46), (10, 39))
    c.put("q", (16, 27), (4, 29), (11, 36), (16, 33), (4, 35)).put("h", (15, 44), (8, 40)).put("b", (6, 30))
    # Mall: ads at the shelves, jeets, a Gatekeeper at the kiosk, an Eye at the far end.
    c.put("a", (21, 12), (39, 20)).put("h", (27, 20), (33, 12)).put("J", (16, 16), (28, 13), (40, 16)).put("K", (30, 19))
    c.put("E", (45, 16)).put("c", (20, 16), (21, 17), (34, 16), (35, 17)).put("G", (44, 21)).put("n", (26, 16), (38, 12))
    c.put("q", (15, 11), (44, 11), (15, 21), (33, 21), (21, 15), (39, 15)).put("Q", (30, 12)).put("h", (22, 21), (39, 11)).put("b", (27, 16))
    # Featured room: the pink badge, a Gatekeeper on stage, ads.
    c.put("2", (25, 4)).put("J", (25, 6)).put("a", (29, 3)).put("h", (21, 3)).put("q", (22, 7), (27, 3)).put("h", (28, 7))
    # T&C archive: Eyes at the turns, bats and cookies in the corridor.
    c.put("E", (57, 11), (58, 27)).put("h", (51, 5), (53, 19), (52, 35)).put("n", (50, 10), (54, 13), (57, 24))
    c.put("c", (55, 4), (54, 5), (56, 20), (55, 21), (54, 28), (53, 29)).put("J", (51, 14), (57, 6), (51, 31))
    c.put("q", (51, 8), (54, 16), (58, 22), (52, 33), (56, 10), (52, 29)).put("h", (57, 8), (55, 29)).put("Q", (53, 37)).put("b", (54, 20))
    # Vault of small print: the gold badge, two Gatekeepers, an ad.
    c.put("3", (54, 43)).put("K", (52, 42)).put("J", (56, 44)).put("a", (51, 44)).put("H", (57, 41)).put("q", (50, 45))
    # The Gate: Gatekeepers in the fence gaps, Eyes behind, cookies and jeets.
    c.put("K", (46, 51), (52, 51)).put("E", (44, 55), (55, 55)).put("c", (45, 49), (46, 49), (53, 49), (54, 49))
    c.put("J", (43, 50), (55, 50), (49, 54)).put("n", (49, 50)).put("G", (50, 55))
    c.put("H", (43, 49)).put("q", (56, 49), (47, 49)).put("h", (50, 49)).put("Q", (43, 54))
    # Heights (2026-11-23): raised lawns and a sunken fountain in the plaza, a sunken mall atrium,
    # the Featured stage, and the T&C corridor climbing over the archive and back down.
    c.lift(22, 32, 5, 4, 2).lift(33, 32, 5, 4, 2).lift(22, 40, 5, 4, 2).lift(33, 40, 5, 4, 2)
    c.lift(27, 36, 6, 4, -2)
    c.lift(22, 13, 16, 7, -2)
    c.lift(22, 3, 6, 2, 2)
    c.ramp(50, 6, 2, 11, 3, 0, along="y").lift(50, 4, 8, 2, 3).ramp(56, 6, 2, 7, 3, 0, along="y")
    return c


def the_feed():
    """Cave 5: The Feed, the inside of the infinite scroll. Out of the garden and into the
    content mine: walls of posts that keep sliding up, trending walls, ring lights. Like Bombs
    debut here (shoot them early, ideally next to their friends).

    Flow: the sign-up screen (quiet) → the Timeline (hub: one long scrolling hall, both
    coloured gates in view) → west, the comment section (threads of wall to wind through),
    blue badge at the top → the blue gate opens the For You page, pink badge in the
    Algorithm's Pick behind it → the pink gate opens Trending, gold badge in the Viral room
    → back down the Timeline, the gold gate opens Log Out and the exit. Six secrets, each a
    post with a banana sticker."""
    c = Cave("THE FEED", 60, 60, theme="feed", par=300, seed=61)
    c.face = 0  # start looking east, at the door to the Timeline

    # 1. Sign-up screen: quiet, one way on.
    c.room(4, 50, 10, 6, floor="j")                                          # (v14: a row shorter, clear of secret 3)
    c.room(1, 51, 2, 3, floor="j").put("S", (3, 52))                         # secret 1: terms you skipped
    c.hall([(14, 52), (19, 52)], width=1, floor="j").put("d", (16, 52))

    # 2. The Timeline (hub): one long hall, the walls scroll up forever.
    c.room(20, 30, 8, 26, wall="V", floor="v", sky="lit")
    c.put("T", (21, 35), (26, 35), (21, 45), (26, 45))
    c.room(29, 34, 3, 3, floor="v").put("S", (28, 35))                       # secret 2: a deleted post

    # 3. West: the comment section, threads of wall to wind through; blue badge at the top.
    c.hall([(14, 38), (19, 38)], width=1, floor="j").put("d", (16, 38))
    c.room(3, 28, 11, 18, floor="v")
    c.put("#", *[(x, 32) for x in range(5, 12)], *[(x, 37) for x in range(3, 10)], *[(x, 42) for x in range(6, 14)])
    c.room(3, 47, 4, 2, floor="v").put("S", (5, 46))                         # secret 3: below the fold

    # 4. Behind the blue gate (north): the For You page; the Algorithm's Pick behind it.
    c.hall([(23, 23), (23, 29)], width=1, floor="j").put("7", (23, 27))
    c.room(16, 10, 16, 13, floor="j", sky="lit")
    c.put("Z", *[(x, 15) for x in range(19, 23)], *[(x, 15) for x in range(25, 29)], *[(x, 19) for x in range(19, 23)], *[(x, 19) for x in range(25, 29)])
    c.room(11, 14, 4, 3, floor="j").put("S", (15, 15))                       # secret 4: not interested
    c.hall([(24, 8), (24, 9)], width=1, floor="j").put("d", (24, 9))
    c.room(20, 3, 8, 5, wall="T", floor="v")

    # 5. Behind the pink gate (east): Trending, the Viral room below it.
    c.hall([(32, 16), (37, 16)], width=1, floor="j").put("8", (34, 16))
    c.room(38, 8, 18, 16, wall="T", floor="v", sky="lit")
    c.put("B", (43, 12), (44, 12), (43, 13), (50, 19), (51, 19), (51, 18))
    c.room(44, 4, 4, 3, floor="v").put("S", (45, 7))                         # secret 5: a shadowbanned post
    c.hall([(49, 24), (49, 25)], width=1, floor="j").put("d", (49, 25))
    c.room(45, 26, 9, 6, floor="j")

    # 6. Behind the gold gate (east of the Timeline): Log Out, and the exit.
    c.hall([(28, 48), (35, 48)], width=1, floor="j").put("9", (31, 48))
    c.room(36, 40, 20, 16, wall="V", floor="j", sky="lit")
    c.put("Z", *[(x, 47) for x in range(39, 47)], *[(x, 47) for x in range(49, 54)])
    c.room(57, 46, 2, 3, floor="j").put("S", (56, 47))                       # secret 6: the account you forgot
    c.put("D", (46, 56))

    # Start: a battery, a banana, quiet. Ring lights, phone poles, piles of likes.
    c.put("P", (8, 52)).put("q", (10, 50)).put("b", (6, 54))
    c.put("F", (6, 47), (13, 55), (20, 30), (27, 30), (20, 55), (27, 55), (3, 28), (13, 45), (16, 10), (31, 22),
          (38, 8), (55, 23), (36, 40), (55, 55), (45, 26))
    c.put("Y", (31, 10), (16, 22), (20, 3), (27, 7), (55, 8), (38, 23), (36, 55), (55, 40))
    c.put("M", (9, 55), (24, 40), (8, 30), (24, 12), (47, 15), (50, 30), (44, 50), (52, 42))
    # Secrets: idols, Seeker phones, big health.
    c.put("I", (1, 52)).put("Q", (2, 53))
    c.put("I", (30, 35)).put("H", (31, 36))
    c.put("I", (4, 48)).put("Q", (5, 47))
    c.put("I", (12, 15)).put("H", (13, 16))
    c.put("I", (45, 5)).put("Q", (46, 6))
    c.put("I", (57, 47)).put("H", (58, 48))
    # Badges.
    c.put("1", (8, 29)).put("2", (24, 4)).put("3", (49, 30))
    # Hand-placed: the Eyes in far corners (never on a doorway), a Gatekeeper in the open.
    c.put("E", (54, 9)).put("K", (50, 51))
    # Timeline: the first Like Bombs, in the open where they can be shot early.
    c.scatter(20, 30, 8, 26, "L3 J3 c4 n1 q6 h3 b2", quiet=(20, 52, 6))
    c.scatter(3, 28, 11, 18, "J4 G1 c5 n2 L1 q8 h3 b2")
    c.scatter(16, 10, 16, 13, "L3 J3 a1 c4 G1 q8 h3 b2")
    c.scatter(20, 3, 8, 5, "J2 a1 q2 h2")
    c.scatter(38, 8, 18, 16, "L3 J4 c5 n2 a1 G1 q10 h3 Q1 b2")
    c.scatter(45, 26, 9, 6, "L2 c3 J1 h2 q4")
    c.scatter(36, 40, 20, 16, "L2 J4 c4 a1 n2 G1 q10 h4 H1 Q1 b2")
    # Heights: the For You page a step up, Trending's stage, Log Out sunk a step.
    c.lift(17, 11, 14, 11, 2)
    c.lift(42, 11, 10, 9, 2)
    c.lift(36, 48, 20, 8, -2)
    return c


def ad_factory():
    """Cave 6: the Ad Factory, where Big Tech stamps out the pop-ups. Riveted steel, presses,
    conveyor belts, billboards under a smoggy sky. The Autoplay Video debuts: it fires a fan
    of ▶ and, killed, cuts to an ad break.

    Flow: the loading bay (quiet) → the Assembly Hall (hub, conveyors, presses) → west, the
    Stamping Room, blue badge → the blue gate opens the Billboard Yard, pink badge in Quality
    Control off its west end → the pink gate opens the Molten Line, gold badge at its foot →
    back through the hall, the gold gate opens Shipping and the exit. Six secrets, each a
    steel plate with a banana sticker."""
    c = Cave("AD FACTORY", 60, 60, theme="factory", par=330, seed=71)
    c.face = 270  # start looking north, up to the hall

    # 1. Loading bay.
    c.room(26, 52, 8, 5, floor="h")
    c.room(35, 54, 2, 2, floor="h").put("S", (34, 54))                      # secret 1: returns bin
    c.hall([(30, 46), (30, 51)], width=1, floor="h").put("d", (30, 49))

    # 2. Assembly Hall (hub): two conveyor lines, presses in the corners, hazard rails.
    c.room(18, 30, 24, 16, floor="h")
    c.room(20, 34, 20, 2, floor="a").room(20, 40, 20, 2, floor="a")
    c.put("T", (19, 32), (40, 32), (19, 43), (40, 43))
    c.put("Z", *[(x, 37) for x in range(24, 28)], *[(x, 37) for x in range(32, 36)])
    c.room(43, 31, 2, 3, floor="h").put("S", (42, 32))                      # secret 2: the foreman's stash

    # 3. West: the Stamping Room, press pillars; blue badge.
    c.hall([(12, 38), (17, 38)], width=1, floor="q").put("d", (15, 38))
    c.room(3, 28, 9, 18, wall="T", floor="q")
    c.put("T", (6, 32), (8, 32), (6, 36), (8, 36), (6, 41), (8, 41))
    c.room(3, 47, 3, 3, floor="q").put("S", (4, 46))                        # secret 3: misprints

    # 4. Behind the blue gate (north): the Billboard Yard, Quality Control off its west end.
    c.hall([(30, 23), (30, 29)], width=1, floor="h").put("7", (30, 26))
    c.room(14, 8, 32, 15, wall="V", floor="h", sky=True)
    c.put("B", (20, 11), (21, 11), (20, 12), (38, 18), (39, 18), (39, 17), (29, 15), (30, 15))
    c.room(26, 4, 4, 3, floor="h").put("S", (27, 7))                        # secret 4: behind the billboard
    c.hall([(11, 12), (13, 12)], width=1, floor="q").put("d", (12, 12))
    c.room(3, 6, 8, 10, floor="q")

    # 5. Behind the pink gate (east): the Molten Line, slurry pouring down its east wall.
    c.hall([(46, 15), (50, 15)], width=1, floor="q").put("8", (48, 15))
    c.room(51, 4, 7, 24, floor="q")
    c.put("W", *[(58, y) for y in range(6, 26) if y % 4])
    c.room(48, 22, 2, 3, floor="q").put("S", (50, 23))                      # secret 5: the cooling tank

    # 6. Behind the gold gate (east of the hall): Shipping, and the exit.
    c.hall([(42, 40), (47, 40)], width=1, floor="h").put("9", (44, 40))
    c.room(48, 34, 10, 22, floor="h")
    c.put("B", (51, 39), (52, 39), (51, 40), (55, 48), (55, 49), (54, 49))
    c.room(45, 50, 2, 3, floor="h").put("S", (47, 51))                      # secret 6: lost parcels
    c.put("D", (58, 50))

    c.put("P", (30, 55)).put("q", (28, 53)).put("b", (32, 53))
    c.put("F", (26, 52), (33, 52), (18, 30), (41, 30), (18, 45), (41, 45), (3, 28), (11, 45), (14, 8), (45, 8),
          (14, 22), (45, 22), (3, 6), (51, 4), (51, 27), (48, 34), (57, 34), (48, 55))
    c.put("Y", (22, 31), (37, 31), (22, 44), (37, 44), (10, 29), (16, 20), (44, 10), (57, 5), (49, 45), (3, 15))
    c.put("M", (27, 55), (25, 38), (34, 38), (5, 44), (24, 21), (36, 9), (8, 8), (53, 12), (50, 53))
    c.put("I", (35, 54)).put("Q", (36, 55))
    c.put("I", (43, 31)).put("H", (44, 33))
    c.put("I", (3, 48)).put("Q", (5, 49))
    c.put("I", (27, 5)).put("H", (29, 4))
    c.put("I", (48, 23)).put("Q", (49, 24))
    c.put("I", (45, 51)).put("H", (46, 52))
    c.put("1", (4, 30)).put("2", (5, 8)).put("3", (54, 26))
    # Autoplay Videos at the far end of each big room; Eyes in far corners.
    c.put("A", (30, 31), (16, 9), (44, 21), (53, 5), (56, 54)).put("E", (57, 55)).put("K", (52, 44))
    c.scatter(18, 30, 24, 16, "J4 c4 a1 G1 q8 h3 b2", quiet=(30, 46, 6))
    c.scatter(3, 28, 9, 18, "J4 c5 L2 n2 G1 q8 h3 b2")
    c.scatter(14, 8, 32, 15, "J5 a1 c4 L3 n2 G1 q10 h4 Q1 b2")
    c.scatter(3, 6, 8, 10, "J2 c3 a1 h2 q4")
    c.scatter(51, 4, 7, 24, "J3 c3 L3 n2 q8 h3 b1")
    c.scatter(48, 34, 10, 22, "J4 c4 L3 a1 n2 G1 q10 h4 H1 Q1 b2")
    # Heights: the conveyor lines on a raised deck, a sunken stamping floor, the yard's loading ramp.
    c.lift(20, 33, 20, 10, 2)
    c.lift(4, 29, 7, 16, -2)
    c.lift(51, 17, 7, 11, -2)
    return c


def notification_center():
    """Cave 7: the Notification Center, where every ping in the world is sent from. Bells,
    badges, red dots. The Notification Hub debuts: a bell on a bracket that hatches bats
    until you break it.

    Flow: the lock screen (quiet) → the Inbox (hub, open, bells on the walls) → south,
    Unread, blue badge → the blue gate opens the Bell Tower, pink badge at its foot → the
    pink gate drops into Do Not Disturb (it isn't), gold badge → the gold gate opens Mute All
    and the exit. Six secrets."""
    c = Cave("NOTIFICATION CENTER", 60, 60, theme="feed", par=330, seed=79)
    c.face = 0

    # 1. Lock screen.
    c.room(3, 3, 8, 6, floor="j")
    c.room(3, 10, 3, 2, floor="j").put("S", (4, 9))                         # secret 1: silent mode
    c.hall([(11, 6), (16, 6)], width=1, floor="j").put("d", (13, 6))

    # 2. The Inbox (hub).
    c.room(17, 2, 26, 14, floor="v", sky="lit")
    c.put("T", (21, 5), (38, 5), (21, 12), (38, 12))
    c.put("Z", *[(x, 9) for x in range(26, 34) if x not in (29, 30)])
    c.room(36, 17, 3, 2, floor="v").put("S", (37, 16))                      # secret 2: archived

    # 3. South: Unread, blue badge.
    c.hall([(21, 16), (21, 19)], width=1, floor="j").put("d", (21, 17))
    c.room(14, 20, 14, 14, floor="v")
    c.put("#", *[(x, 26) for x in range(14, 22)], *[(x, 28) for x in range(20, 28)])
    c.room(10, 25, 3, 3, floor="v").put("S", (13, 25))                      # secret 3: marked as read

    # 4. Behind the blue gate (east): the Bell Tower.
    c.hall([(43, 8), (47, 8)], width=1, floor="j").put("7", (45, 8))
    c.room(48, 3, 9, 30, wall="T", floor="j", sky="lit")
    c.put("T", (50, 10), (54, 10), (50, 18), (54, 18), (50, 25), (54, 25))
    c.room(58, 10, 1, 3, floor="j").put("S", (57, 11))                      # secret 4: the bell rope

    # 5. Behind the pink gate (west of the tower's foot): Do Not Disturb.
    c.hall([(40, 30), (47, 30)], width=1, floor="j").put("8", (44, 30))
    c.room(30, 24, 10, 14, floor="j")
    c.put("B", (33, 28), (34, 28), (33, 29), (36, 33), (37, 33))
    c.room(41, 34, 2, 3, floor="j").put("S", (40, 35))                      # secret 5: snoozed

    # 6. Behind the gold gate (south): Mute All, a long way round to the exit.
    c.hall([(35, 38), (35, 43)], width=1, floor="j").put("9", (35, 40))
    c.room(20, 44, 30, 12, wall="V", floor="v", sky="lit")
    c.put("V", *[(x, 49) for x in range(20, 47)])
    c.room(51, 48, 3, 3, floor="v").put("S", (50, 49))                      # secret 6: unsubscribe
    c.put("D", (35, 56))

    c.put("P", (5, 5)).put("q", (8, 7)).put("b", (9, 4))
    c.put("F", (3, 3), (10, 8), (17, 2), (42, 2), (17, 15), (42, 15), (14, 20), (27, 33), (48, 3), (56, 3),
          (48, 32), (56, 32), (30, 24), (39, 37), (20, 44), (49, 44), (20, 55), (49, 55))
    c.put("Y", (25, 3), (34, 14), (15, 32), (52, 14), (52, 29), (31, 36), (26, 50), (44, 54))
    c.put("M", (6, 4), (30, 6), (24, 22), (52, 6), (35, 26), (28, 46), (40, 53))
    c.put("I", (3, 11)).put("Q", (5, 10))
    c.put("I", (36, 17)).put("H", (38, 18))
    c.put("I", (10, 26)).put("Q", (11, 27))
    c.put("I", (58, 10)).put("H", (58, 12))
    c.put("I", (41, 34)).put("Q", (42, 36))
    c.put("I", (52, 49)).put("H", (53, 50))
    c.put("1", (16, 31)).put("2", (52, 31)).put("3", (31, 25))
    # Notification Hubs against the walls, the first one high in the Inbox (v13: 9 → 3, owner
    # 2026-12-04 "Monkes Caves 7 is too hard"; Like Bombs 12 → 7 below).
    c.put("N", (41, 3), (48, 22), (21, 45))
    c.put("H", (21, 32))  # the badge room (Unread): its neighbour's hub went in v13, a big health instead
    c.put("A", (52, 6), (47, 46)).put("K", (30, 52)).put("E", (21, 55))
    c.scatter(17, 2, 26, 14, "J4 c5 n1 a1 L1 G1 q10 h3 b2", quiet=(16, 6, 7))
    c.scatter(14, 20, 14, 14, "J3 c4 L1 a1 q8 h4 b2")
    c.scatter(48, 3, 9, 30, "J3 c4 L2 a1 G1 q10 h4 Q1 b2")
    c.scatter(30, 24, 10, 14, "J2 c3 L1 q6 h3 b1")
    c.scatter(20, 44, 30, 12, "J4 c5 L2 a1 n1 G1 q12 h4 H1 Q1 b2")
    # Heights: the Inbox's raised middle, Unread down a step, the tower climbing south.
    c.lift(23, 4, 14, 10, 2)
    c.lift(14, 27, 14, 7, -2)
    c.ramp(48, 4, 9, 2, 0, 2, along="y").lift(48, 6, 9, 19, 2).ramp(48, 25, 9, 2, 2, 0, along="y")
    return c


def the_cloud():
    """Cave 8: The Cloud, Big Tech's servers above the weather, your data on islands linked by
    glass bridges. Everything you've met so far, together, with a long fall of daylight
    under your feet.

    Flow: the landing deck (quiet) → the Main Deck (hub, open sky) → the west bridge to
    Storage, blue badge → the blue gate opens Sync (server rows), the bridge west of it goes
    to Backup with the pink badge → the pink gate opens Cold Storage, gold badge → back to
    the deck, the gold gate opens the Edge and the exit. Six secrets."""
    c = Cave("THE CLOUD", 60, 60, theme="cloud", par=360, seed=83)
    c.face = 270

    # 1. Landing deck.
    c.room(26, 50, 8, 7, floor="n", sky=True)
    c.room(35, 53, 2, 3, floor="n").put("S", (34, 54))                      # secret 1: the drone pad
    c.hall([(30, 44), (30, 49)], width=1, floor="i").put("d", (30, 47))

    # 2. The Main Deck (hub).
    c.room(20, 30, 20, 14, floor="n", sky=True)
    c.put("T", (23, 33), (36, 33), (23, 40), (36, 40))

    # 3. West bridge: Storage, blue badge.
    c.hall([(10, 36), (19, 36)], width=2, floor="i", sky=True)
    c.room(2, 28, 8, 16, floor="i")
    c.put("T", (4, 32), (7, 32), (4, 39), (7, 39))
    c.room(2, 45, 3, 3, floor="i").put("S", (3, 44))                        # secret 2: a forgotten folder

    # 4. Behind the blue gate (north): Sync, server rows; the bridge west to Backup.
    c.hall([(30, 23), (30, 29)], width=1, floor="i").put("7", (30, 26))
    c.room(18, 10, 24, 13, floor="r")
    c.put("T", *[(x, y) for y in (13, 19) for x in list(range(20, 28)) + list(range(32, 40))])
    c.room(28, 6, 4, 3, floor="r").put("S", (29, 9))                        # secret 3: the duplicate
    c.hall([(10, 16), (17, 16)], width=2, floor="i", sky=True)
    c.room(2, 8, 8, 14, floor="i")
    c.room(11, 9, 3, 3, floor="i").put("S", (10, 10))                       # secret 4: the old phone backup

    # 5. Behind the pink gate (east): Cold Storage.
    c.hall([(42, 16), (47, 16)], width=1, floor="i").put("8", (44, 16))
    c.room(48, 4, 10, 22, floor="i")
    c.put("T", (51, 9), (54, 9), (51, 14), (54, 14), (51, 19), (54, 19))
    c.room(44, 5, 3, 3, floor="i").put("S", (47, 6))                        # secret 5: frozen account

    # 6. Behind the gold gate (east of the deck): the Edge, and the exit.
    c.hall([(40, 38), (46, 38)], width=1, floor="i").put("9", (43, 38))
    c.room(47, 32, 11, 24, floor="n", sky=True)
    c.put("T", (50, 40), (54, 40), (50, 47), (54, 47))
    c.room(44, 48, 2, 3, floor="n").put("S", (46, 49))                      # secret 6: offline mode
    c.put("D", (52, 56))

    c.put("P", (30, 54)).put("q", (28, 52)).put("b", (32, 52))
    c.put("F", (26, 50), (33, 50), (20, 30), (39, 30), (20, 43), (39, 43), (2, 28), (9, 43), (18, 10), (41, 10),
          (18, 22), (41, 22), (2, 8), (9, 21), (48, 4), (57, 25), (47, 32), (57, 32), (47, 55))
    c.put("Y", (28, 31), (31, 42), (5, 28), (24, 16), (36, 16), (5, 21), (57, 4), (57, 55))
    c.put("M", (26, 36), (33, 36), (8, 36), (30, 11), (6, 12), (52, 24), (52, 34), (49, 52))
    c.put("I", (35, 53)).put("Q", (36, 55))
    c.put("I", (2, 46)).put("H", (4, 47))
    c.put("I", (29, 7)).put("Q", (30, 6))
    c.put("I", (12, 10)).put("H", (13, 11))
    c.put("I", (44, 6)).put("Q", (45, 7))
    c.put("I", (44, 49)).put("H", (45, 50))
    c.put("1", (3, 29)).put("2", (3, 9)).put("3", (57, 5))
    c.put("A", (30, 31), (8, 20), (52, 50)).put("N", (2, 43), (18, 21), (48, 25), (47, 55))
    c.put("E", (41, 10), (57, 25)).put("K", (52, 44))
    c.scatter(20, 30, 20, 14, "J3 c4 L3 a1 n1 q8 h3 b2", quiet=(30, 44, 6))
    c.scatter(2, 28, 8, 16, "J3 c4 L2 a1 G1 q8 h3 b2")
    c.scatter(18, 10, 24, 13, "J3 c5 L3 a1 n1 G1 q10 h3 Q1 b2")
    c.scatter(2, 8, 8, 14, "J2 c3 L2 a1 q6 h2 b1")
    c.scatter(48, 4, 10, 22, "J3 c4 L3 n1 q8 h3 b1")
    c.scatter(47, 32, 11, 24, "J4 c5 L3 a1 n1 G1 q12 h4 H1 Q1 b2")
    # Heights: the glass bridges dip a step, Sync on a raised floor, the Edge drops away south.
    c.lift(11, 36, 8, 2, -2).lift(11, 16, 6, 2, -2)
    c.lift(18, 10, 24, 13, 2)
    c.ramp(47, 44, 11, 3, 0, -2, along="y").lift(47, 47, 11, 9, -2)
    return c


def the_basement():
    """Cave 9: the Basement, service level B9 under Big Tech HQ. Boilers, pipes, server
    closets, a loading dock and the service elevator up to the tower. The last gauntlet:
    every enemy you've met, in the dark.

    Flow: the storm drain (quiet) → the Boiler Room (hub) → west, the Pipe Maze, blue badge at
    the top → the blue gate opens the Server Closet Row, pink badge in the Security Office
    north of it → the pink gate opens Loading Dock B, gold badge → back to the boilers, the
    gold gate opens the Service Elevator. Six secrets."""
    c = Cave("THE BASEMENT", 60, 60, theme="factory", par=390, seed=89)
    c.face = 0

    # 1. Storm drain.
    c.room(3, 50, 9, 7, floor="h")
    c.room(4, 46, 3, 3, floor="h").put("S", (5, 49))                        # secret 1: the rat run
    c.hall([(12, 53), (15, 53)], width=1, floor="h").put("d", (13, 53))

    # 2. The Boiler Room (hub).
    c.room(16, 36, 22, 18, floor="h")
    c.put("T", (20, 40), (33, 40), (20, 49), (33, 49))
    c.put("Z", *[(x, 44) for x in range(22, 26)], *[(x, 45) for x in range(28, 32)])
    c.room(26, 55, 3, 2, floor="h").put("S", (27, 54))                      # secret 2: under the grate

    # 3. West: the Pipe Maze, blue badge at the top.
    c.hall([(13, 40), (15, 40)], width=1, floor="q").put("d", (14, 40))
    c.room(3, 22, 10, 22, floor="q")
    c.put("Z", *[(x, 26) for x in range(3, 11)], *[(x, 31) for x in range(5, 13)], *[(x, 36) for x in range(3, 11)])
    c.room(5, 18, 3, 3, floor="q").put("S", (6, 21))                        # secret 3: the valve room

    # 4. Behind the blue gate (north): the Server Closet Row; the Security Office above it.
    c.hall([(27, 29), (27, 35)], width=1, floor="h").put("7", (27, 32))
    c.room(16, 14, 24, 15, floor="q")
    c.put("T", *[(x, y) for y in (18, 24) for x in list(range(18, 26)) + list(range(30, 38))])
    c.hall([(25, 11), (25, 13)], width=1, floor="h").put("d", (25, 12))
    c.room(20, 3, 12, 8, floor="h")
    c.room(33, 5, 2, 3, floor="h").put("S", (32, 6))                        # secret 4: the guard's locker

    # 5. Behind the pink gate (east): Loading Dock B.
    c.hall([(40, 20), (45, 20)], width=1, floor="h").put("8", (42, 20))
    c.room(46, 4, 12, 26, floor="h")
    c.put("B", (49, 8), (50, 8), (49, 9), (54, 15), (55, 15), (55, 16), (49, 23), (50, 23))
    c.room(42, 6, 3, 3, floor="h").put("S", (45, 7))                        # secret 5: a pallet of phones

    # 6. Behind the gold gate (east of the boilers): the Service Elevator up to HQ.
    c.hall([(38, 46), (44, 46)], width=1, floor="h").put("9", (41, 46))
    c.room(45, 36, 13, 20, floor="q")
    c.put("W", *[(x, 56) for x in range(46, 57) if x != 51])
    c.room(42, 50, 2, 3, floor="q").put("S", (44, 51))                      # secret 6: the maintenance hatch
    c.put("D", (51, 56))

    c.put("P", (6, 53)).put("q", (9, 51)).put("b", (4, 55))
    c.put("F", (3, 50), (11, 56), (16, 36), (37, 36), (16, 51), (37, 53), (3, 43), (12, 22), (16, 14), (39, 14),
          (16, 28), (39, 28), (20, 3), (31, 10), (46, 4), (57, 29), (45, 36), (57, 55))
    c.put("Y", (24, 37), (29, 52), (11, 42), (17, 22), (38, 21), (28, 4), (52, 4), (46, 29), (57, 45), (45, 55))
    c.put("M", (8, 51), (27, 41), (7, 40), (27, 16), (24, 8), (52, 26), (50, 40))
    c.put("I", (4, 47)).put("Q", (6, 46))
    c.put("H", (43, 46))  # v17: big health behind the gold gate, and one ad fewer in the elevator room
    c.put("I", (26, 55)).put("H", (28, 56))
    c.put("I", (5, 19)).put("Q", (7, 20))
    c.put("I", (33, 5)).put("H", (34, 7))
    c.put("I", (42, 7)).put("Q", (44, 8))
    c.put("I", (42, 51)).put("H", (43, 52))
    c.put("1", (4, 23)).put("2", (30, 4)).put("3", (57, 28))
    c.put("A", (36, 37), (17, 15), (52, 5), (56, 54)).put("N", (37, 52), (12, 23), (57, 4), (45, 42))
    c.put("E", (39, 15), (57, 37)).put("K", (28, 21), (52, 10), (51, 44))
    c.scatter(16, 36, 22, 18, "J5 c5 L3 a1 n1 G1 q10 h3 b2", quiet=(15, 53, 7))
    c.scatter(3, 22, 10, 22, "J4 c6 L3 n2 G1 q10 h4 b2")
    c.scatter(16, 14, 24, 15, "J4 c5 L3 a1 n1 G1 q10 h3 Q1 b2")
    c.scatter(20, 3, 12, 8, "J3 a1 L2 c2 h3 q4")
    c.scatter(46, 4, 12, 26, "J3 c5 L4 a1 n1 G2 q12 h4 H1 Q1 b2")
    c.scatter(45, 36, 13, 20, "J5 c5 L4 n1 G1 q12 h4 H1 Q1 b2")
    # Heights: a sunken boiler pit, the server row up on a raised floor, the dock's ramp down.
    c.lift(22, 41, 10, 7, -2)
    c.lift(16, 14, 24, 15, 2)
    c.ramp(46, 4, 12, 3, 0, -2, along="y").lift(46, 7, 12, 23, -2)
    return c


def big_tech_hq():
    """Cave 10 (cave 5 until caves 5–9 were added, 2026-12-02): Big Tech HQ, the tower itself. The finale: the Banana Phone waits on the roof.

    Flow: the street (night sky) → a revolving door into the marble Lobby (hub, glass atrium,
    ad screens, Gatekeepers at security) → west, the open-plan office (cubicle rows, jeets at
    every desk), blue badge in the corner office → the blue gate east opens Ad Sales (screen
    walls, Eyes, ads), pink badge in The Algorithm → the pink gate north opens Legal &
    Lobbying (walnut offices, Gatekeepers) and the Boardroom, gold badge on the table → the
    gold gate opens the executive elevator to the rooftop helipad: the Banana Phone, out of
    its case it pings notification bats for backup; the exit is the helicopter. Seven secrets,
    each a glass panel with a banana sticker."""
    c = Cave("BIG TECH HQ", 60, 60, boss="phone", theme="hq", par=330, seed=53)
    c.face = 270
    c.extra = {"bossHp": 22, "bossArmour": 8, "bossMinions": True, "rng": 4}  # rng: same random numbers as when it was cave 5; hp 28 → 22 in v17

    # 1. The street, under the night sky; a revolving door into the lobby.
    c.room(25, 53, 10, 5, floor="u", sky=True)
    c.hall([(30, 47), (30, 52)], width=1, floor="u").put("d", (30, 50))
    c.room(36, 55, 2, 2, floor="u").put("S", (35, 55))                      # secret 1: the smokers' corner

    # 2. The Lobby (hub): marble, a glass atrium, ad screens on the pillars, the security desk.
    c.room(18, 32, 24, 15, floor="u")
    c.room(24, 36, 12, 7, floor="u", sky="lit")
    c.put("T", (22, 35), (22, 36), (37, 35), (37, 36), (22, 42), (22, 43), (37, 42), (37, 43))
    c.put("V", (28, 44), (29, 44), (30, 44), (31, 44))                        # security desk
    c.room(43, 33, 2, 3, floor="u").put("S", (42, 34))                      # secret 2: lost badges

    # 3. West: the open-plan office. Cubicle rows, blue badge in the corner office.
    c.room(2, 28, 15, 20, floor="t")
    c.hall([(17, 39), (17, 40)], width=1, floor="t")
    for y in (31, 35, 39, 43):
        c.put("Z", *[(x, y) for x in range(4, 15) if x != 9])
    c.hall([(5, 48), (5, 48)], width=1, floor="t").put("d", (5, 48))
    c.room(3, 49, 6, 4, wall="V", floor="y")
    c.room(10, 24, 3, 3, floor="t").put("S", (11, 27))                      # secret 3: the nap pod

    # 4. Behind the blue gate (east): Ad Sales. Screen walls, The Algorithm upstairs.
    c.hall([(42, 40), (45, 40)], width=1, floor="t").put("7", (43, 40))
    c.room(46, 28, 12, 20, floor="t")
    c.put("T", *[(x, y) for x in (50, 54) for y in list(range(31, 35)) + list(range(41, 45))])
    c.hall([(51, 27), (51, 27)], width=1, floor="u").put("d", (51, 27))
    c.room(47, 22, 10, 5, wall="T", floor="u")
    c.room(50, 49, 3, 2, floor="t").put("S", (51, 48))                      # secret 4: the shredder

    # 5. Behind the pink gate (north): Legal & Lobbying, then the Boardroom.
    c.hall([(30, 25), (30, 31)], width=1, floor="t").put("8", (30, 28))
    c.room(14, 15, 30, 10, wall="V", floor="t")
    for x in (20, 26, 32, 38):
        c.put("V", *[(x, y) for y in range(15, 22) if y != 18])
    c.room(10, 17, 3, 3, floor="t").put("S", (13, 18))                      # secret 5: the lobbyist's safe
    c.hall([(30, 12), (30, 14)], width=1, floor="y").put("d", (30, 13))
    c.room(22, 4, 16, 8, wall="V", floor="y")
    c.put("V", *[(x, y) for x in range(26, 34) for y in (7, 8)])             # the boardroom table
    c.room(39, 5, 2, 3, floor="y").put("S", (38, 6))                        # secret 6: the golden parachute

    # 6. Behind the gold gate: the executive elevator, then the roof.
    c.hall([(13, 22), (8, 22), (8, 12)], width=1, floor="u").put("9", (10, 22))
    c.room(8, 14, 1, 6, wall="W", floor="u")
    c.room(2, 2, 16, 10, floor="z", sky=True)
    c.room(19, 3, 2, 2, floor="z").put("S", (18, 4))                        # secret 7: the drone hangar
    c.put("D", (1, 6))

    # Start: a battery, a banana.
    c.put("P", (29, 56)).put("q", (27, 54)).put("b", (32, 54))
    # Logo pylons (light), plants, water coolers.
    c.put("F", (18, 32), (41, 32), (18, 46), (41, 46), (2, 28), (16, 47), (46, 28), (57, 47), (14, 15), (43, 24), (2, 2), (17, 11), (25, 53), (34, 53))
    c.put("Y", (24, 33), (35, 33), (24, 45), (35, 45), (16, 28), (2, 47), (57, 28), (46, 47), (22, 4), (37, 11))
    c.put("M", (20, 38), (39, 38), (9, 29), (55, 38), (17, 23), (40, 23), (36, 4))
    # Secrets: idols, Seeker phones, big health.
    c.put("I", (36, 55)).put("Q", (37, 56))
    c.put("I", (43, 33)).put("H", (44, 35))
    c.put("I", (10, 24)).put("Q", (12, 25))
    c.put("I", (50, 49)).put("H", (52, 50))
    c.put("I", (10, 17)).put("Q", (12, 19))
    c.put("I", (39, 5)).put("H", (40, 7))
    c.put("I", (19, 3)).put("Q", (20, 4))

    # Lobby: Gatekeepers at security, an Eye on the atrium, ads on the screens, jeets.
    c.put("a", (36, 39)).put("E", (30, 33)).put("J", (19, 34), (40, 36))
    c.put("c", (33, 37), (34, 37), (20, 40), (21, 41)).put("n", (30, 39))
    c.put("q", (19, 40), (40, 35), (25, 46), (34, 46), (23, 39)).put("h", (19, 45), (40, 33), (26, 46), (33, 46)).put("Q", (29, 36)).put("b", (30, 41))
    # Open-plan office: a jeet at every other desk, cookies, goblins in the aisles.
    c.put("J", (5, 30), (12, 33), (6, 37), (13, 41), (4, 45), (11, 46)).put("c", (9, 32), (9, 36), (9, 40), (9, 44), (15, 30), (3, 38))
    c.put("G", (3, 33), (15, 45)).put("n", (7, 29)).put("a", (8, 46))
    c.put("q", (3, 29), (15, 33), (3, 42), (14, 42), (8, 34)).put("h", (15, 41), (4, 36)).put("Q", (8, 41)).put("b", (12, 29))
    # Corner office: the blue badge, the boss's PA.
    c.put("1", (5, 51)).put("J", (7, 50)).put("h", (3, 52)).put("q", (8, 52))
    # Ad Sales: ads at the screens, Eyes down the aisles, jeets, a Gatekeeper.
    c.put("a", (52, 30)).put("E", (56, 30)).put("K", (56, 45))
    c.put("J", (48, 32), (56, 36)).put("c", (52, 35), (52, 36), (52, 40), (52, 41)).put("n", (57, 41))
    c.put("q", (47, 29), (57, 33), (47, 40), (57, 46), (53, 47), (48, 38)).put("h", (49, 37), (55, 40), (47, 42), (53, 28)).put("Q", (57, 29)).put("b", (52, 33))
    # The Algorithm: the pink badge, an Eye that never blinks, ads.
    c.put("2", (51, 23)).put("E", (55, 24)).put("a", (48, 25)).put("h", (54, 23)).put("q", (48, 23))
    # Legal & Lobbying: Gatekeepers in the corridor, jeets in the offices, cookies.
    c.put("J", (16, 16), (41, 20), (37, 23)).put("G", (17, 21), (41, 16))
    c.put("c", (40, 22), (41, 23), (17, 17)).put("n", (19, 23)).put("a", (24, 19))
    c.put("q", (15, 23), (42, 24), (22, 20), (34, 19), (28, 16)).put("h", (18, 18), (37, 19)).put("Q", (29, 23)).put("b", (36, 22))
    # Boardroom: the gold badge on the table's head, Gatekeepers, an Eye at the far end.
    c.put("3", (35, 7)).put("G", (24, 7)).put("E", (36, 4)).put("J", (30, 5))
    c.put("H", (23, 5)).put("q", (36, 10), (26, 10)).put("h", (33, 5), (29, 10))
    # The roof: the Banana Phone, its entourage, supplies round the edge.
    c.put("X", (15, 3)).put("H", (8, 17))
    c.put("H", (3, 3), (16, 10)).put("Q", (16, 3), (3, 10), (8, 15)).put("q", (8, 11), (12, 2), (2, 6), (17, 7)).put("h", (8, 13), (2, 9))
    # Heights (2026-11-23): a sunken atrium in the lobby, The Algorithm upstairs from Ad Sales,
    # the Boardroom up a flight from Legal, a helipad on the roof.
    c.lift(24, 36, 12, 7, -2)
    c.ramp(49, 28, 5, 4, 3, 0, along="y").lift(51, 27, 1, 1, 3).lift(47, 22, 10, 5, 3)
    c.ramp(30, 12, 1, 3, 2, 0, along="y").lift(22, 4, 16, 8, 2).lift(38, 5, 3, 3, 2)
    c.lift(6, 4, 6, 4, 2)
    return c


class Arena(Cave):
    """A Jungle Royale versus map: no doors, badges, enemies or exit; spawn points (R)
    and pickups only. Doors stay out so the match server only has to know walls."""

    def check(self):
        rows = self.rows()
        find = lambda ch: [(i, j) for j, r in enumerate(rows) for i, c in enumerate(r) if c == ch]
        spawns = find("R")
        assert len(spawns) >= 6, f"{self.name}: need 6+ spawn points"
        assert not any(c in r for r in rows for c in "PDdS789123JGXcnaKEANL"), f"{self.name}: arenas have no doors, secrets, badges or enemies"
        seen, q = {spawns[0]}, deque([spawns[0]])
        while q:
            x, y = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = (x + dx, y + dy)
                if rows[n[1]][n[0]] in FLOORISH and n not in seen:
                    seen.add(n); q.append(n)
        stray = [(i, j, c) for j, r in enumerate(rows) for i, c in enumerate(r) if c in FLOORISH and (i, j) not in seen]
        assert not stray, f"{self.name}: floor cut off from the spawns {stray[:5]}"
        # Spawns spread out: no two closer than 6 tiles.
        for a in spawns:
            for b in spawns:
                assert a == b or math.dist(a, b) >= 6, f"{self.name}: spawns {a} and {b} too close"
        count = lambda s: sum(r.count(ch) for r in rows for ch in s)
        return {"spawns": len(spawns), "health": count("hH"), "ammo": count("q") * 10 + count("Q") * 40, "floor": len(seen)}


def temple_ring():
    """Jungle Royale arena 1: a sunlit temple courtyard (the big health sits in the
    middle, in the open) inside a ring of dark root tunnels joining four jungle
    clearings. Every spawn has two ways out; the courtyard pillars break sightlines."""
    a = Arena("TEMPLE RING", 34, 34, theme="jungle", seed=11)
    a.face = 0
    for cx, cy, wall in ((6, 6, "V"), (27, 6, "Z"), (6, 27, "Z"), (27, 27, "V")):
        a.blob(cx, cy, 4.5, 4.2, wall=wall, floor="g", sky=True)
    a.room(3, 24, 5, 3, floor="w", sky=True)                                   # SW pool
    for pts in (((6, 6), (27, 6)), ((27, 6), (27, 27)), ((6, 27), (27, 27)), ((6, 6), (6, 27))):
        a.hall(list(pts), floor="m")                                           # the ring (dark)
    a.room(12, 12, 10, 10, floor="s", sky=True)                                # courtyard
    for pts in (((16, 7), (16, 12)), ((16, 21), (16, 27)), ((7, 16), (12, 16)), ((21, 16), (27, 16))):
        a.hall(list(pts), floor="s")                                           # four spokes in
    a.put("T", (14, 14), (19, 14), (14, 19), (19, 19))                          # pillars
    a.put("F", (12, 12), (21, 12), (12, 21), (21, 21))                          # torches in the corners
    a.put("M", (10, 6), (23, 6), (10, 28), (23, 28), (6, 11), (28, 22))
    a.put("R", (5, 5), (28, 5), (5, 28), (28, 28), (16, 9), (16, 25), (9, 16), (25, 16))
    a.put("H", (16, 16)).put("h", (8, 8), (25, 25)).put("Q", (25, 8), (8, 25))
    a.put("q", (17, 6), (17, 28), (6, 17), (28, 17))
    return a


ARENAS = [temple_ring]




def png(rows, path, cs=8):
    col = {"#": (70, 62, 86), "V": (40, 110, 50), "T": (150, 140, 104), "Z": (130, 170, 60), "W": (80, 160, 220),
           "d": (150, 90, 40), "Y": (60, 160, 60), "F": (255, 150, 40), "M": (120, 230, 255), "I": (255, 240, 120),
           "q": (60, 220, 170), "Q": (30, 200, 150), "H": (255, 40, 60), "C": (130, 60, 90), "B": (150, 98, 50), "S": (90, 200, 120), "D": (233, 22, 113),
           "7": (60, 140, 255), "8": (233, 22, 113), "9": (255, 210, 63), ".": (24, 21, 30), "P": (255, 255, 255),
           "b": (255, 210, 63), "h": (240, 70, 80), "1": (60, 140, 255), "2": (233, 22, 113), "3": (255, 210, 63),
           "J": (46, 160, 80), "G": (150, 70, 210), "X": (255, 60, 60), "c": (206, 152, 84), "n": (255, 230, 120),
           "a": (90, 140, 255), "K": (150, 150, 170), "E": (190, 110, 255), "R": (120, 255, 255),
           "A": (40, 60, 200), "N": (255, 170, 0), "L": (255, 90, 150)}
    H, W = len(rows) * cs, len(rows[0]) * cs
    raw = bytearray()
    for j in range(H):
        raw.append(0)
        for i in range(W):
            ch = rows[j // cs][i // cs]
            r, g, b = col.get(ch, (0, 0, 0))
            if ch not in "#C.BS789DVTZWd" and ch in col:  # things: a dot on floor
                dx, dy = i % cs - cs / 2 + 0.5, j % cs - cs / 2 + 0.5
                if dx * dx + dy * dy > (cs / 2.4) ** 2: r, g, b = col["."]
            raw += bytes((r, g, b))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))


def main():
    caves = [lost_temple(), paper_hands_alley()] + [mix_secrets(f()) for f in (
        data_center, walled_garden, the_feed, ad_factory, notification_center, the_cloud, the_basement, big_tech_hq)]
    caves = [no_bananas(c) for c in caves]
    levels = []
    for c in caves:
        stats = c.check()
        print(f"{c.name}: {c.w}x{c.h} {stats}")
        levels.append(c.level())
    if "--png" in sys.argv:
        d = Path(sys.argv[sys.argv.index("--png") + 1])
        for k, lv in enumerate(levels[:len(caves)]):
            png(lv["rows"], d / f"cave{k + 1}.png")
    body = ",\n".join("  " + json.dumps(lv, separators=(", ", ": ")).replace('"rows": [', '"rows": [\n    ').replace('", "', '",\n    "') for lv in levels)
    OUT.write_text("// Generated by scripts/caves/build-levels.py: edit the builder, not this file.\n"
                   "// Change a level → bump CAVES_VERSION in caves.js and worker-actions/src/caves.ts.\n"
                   f"export const LEVELS = [\n{body},\n];\n")
    print("wrote", OUT.relative_to(ROOT))
    arenas = []
    for build in ARENAS:
        a = build()
        print(f"arena {a.name}: {a.w}x{a.h} {a.check()}")
        arenas.append(a.level())
        if "--png" in sys.argv:
            png(arenas[-1]["rows"], Path(sys.argv[sys.argv.index("--png") + 1]) / f"arena{len(arenas)}.png")
    body = ",\n".join("  " + json.dumps(lv, separators=(", ", ": ")).replace('"rows": [', '"rows": [\n    ').replace('", "', '",\n    "') for lv in arenas)
    OUT_ARENAS.write_text("// Generated by scripts/caves/build-levels.py: edit the builder, not this file.\n"
                          "// Jungle Royale versus arenas (caves-royale.js).\n"
                          f"export const ARENAS = [\n{body},\n];\n")
    print("wrote", OUT_ARENAS.relative_to(ROOT))


if __name__ == "__main__":
    main()
