# The portraits on the Monke Mania wall and crates: 48 Saga Monkes shrunk to one small sheet (12 x 4, 32 px each).
# uv run --with pillow python -I scripts/racer/gen-monke-wall.py <MonkeLedger export.json> <cache dir> <out.png>
import concurrent.futures as C, json, os, sys, urllib.request
from io import BytesIO
from PIL import Image
src, cache, out = sys.argv[1:4]
img = {m["number"]: m["image"] for m in json.load(open(src))}
# wave 1 spread across the collection, wave 2 one-of-ones, wave 3 Tech Noir
W1 = [n for n in range(37, 8888, 277)][:32]; W2 = [8900, 8911, 8930, 8944, 8957, 8965, 8973, 8982]; W3 = [8995, 9111, 9250, 9402, 9555, 9700, 9850, 10001]
def near(n):
    while n not in img: n += 1
    return n
nums = [near(n) for n in W1 + W2 + W3]
def get(n):
    p = os.path.join(cache, f"{n}.img")
    if not os.path.exists(p):
        r = urllib.request.Request(img[n], headers={"user-agent": "Mozilla/5.0"})
        d = urllib.request.urlopen(r, timeout=30).read(); open(p, "wb").write(d)
    return Image.open(BytesIO(open(p, "rb").read())).convert("RGB").resize((32, 32), Image.NEAREST)
with C.ThreadPoolExecutor(12) as ex: pics = list(ex.map(get, nums))
sheet = Image.new("RGB", (12 * 32, 4 * 32))
order = [(i * 17) % 48 for i in range(48)]  # mix the waves
for k, j in enumerate(order): sheet.paste(pics[j], ((k % 12) * 32, (k // 12) * 32))
sheet.quantize(128, dither=0).save(out, optimize=True); print(len(nums), os.path.getsize(out), "bytes")
