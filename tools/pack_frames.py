import json
import sys
from pathlib import Path

from PIL import Image

work, target, fps, encoding = sys.argv[1:]
paths = sorted(Path(work).glob("*.png"))
first, *rest = (Image.open(path).convert("RGBA") for path in paths)
still = Path(f"{target}_still.webp")
first.save(still, quality=90, method=6)
print(f"{still.name} {still.stat().st_size // 1024} KB")
if rest:
    moving = Path(f"{target}.avif")
    first.save(moving, save_all=True, append_images=rest, duration=round(1000 / int(fps)), **json.loads(encoding))
    print(f"{moving.name} {moving.stat().st_size // 1024} KB, {len(paths)} frames")
