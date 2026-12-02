"""Cut Codex renders into the category icons and box art the page shows.

    python tools/icons.py sheet art/icon-sheet.png   the nine built-in icons, 3 x 3 sheet
    python tools/icons.py art art/box-art.png        assets/box-art.png, white ground made clear
    python tools/icons.py art art/trailer-art.png    assets/trailer-art.png, the same way
    python tools/icons.py one <render.png> <key>     one icon for a recorded category

Run from the box-stock folder. The sheet order matches CATS in store.js.
"""
import io
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CATS_DIR = ROOT / "assets" / "cats"
SHEET = ["plumbing", "electrical", "fixings", "sealants", "concrete", "tools", "ppe", "fencing", "general"]
ICON_PX = 128
ART_PX = 600


def trim(im, pad=0.08):
    """Crop to what is not white, square it on white, and leave a margin."""
    im = im.convert("RGB")
    diff = ImageChops.difference(im, Image.new("RGB", im.size, "white")).convert("L")
    box = diff.point(lambda v: 255 if v > 18 else 0).getbbox()
    if not box:
        raise SystemExit("icons: image is blank white, nothing to crop")
    im = im.crop(box)
    side = int(max(im.size) * (1 + 2 * pad))
    out = Image.new("RGB", (side, side), "white")
    out.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return out


def save_icon(im, key):
    if not key.replace("-", "").isalnum() or key != key.lower():
        raise SystemExit("icons: key %r is not a category key (lower case letters, digits, hyphens)" % key)
    CATS_DIR.mkdir(parents=True, exist_ok=True)
    write(CATS_DIR / (key + ".png"), trim(im).resize((ICON_PX, ICON_PX), Image.LANCZOS).quantize(64, dither=Image.Dither.NONE))


def sheet(path):
    im = Image.open(path).convert("RGB")
    cw, ch = im.width / 3, im.height / 3
    for i, key in enumerate(SHEET):
        r, c = divmod(i, 3)
        # Shave 3 % off each cell edge so a neighbour's stray pixel cannot widen the crop.
        save_icon(im.crop((int(c * cw + cw * .03), int(r * ch + ch * .03),
                           int((c + 1) * cw - cw * .03), int((r + 1) * ch - ch * .03))), key)


def art(path):
    im = trim(Image.open(path), pad=0.03).resize((ART_PX, ART_PX), Image.LANCZOS)
    # Clear only the white that touches the edge, so white parts inside the drawing stay.
    marker = (255, 0, 255)
    for corner in ((0, 0), (ART_PX - 1, 0), (0, ART_PX - 1), (ART_PX - 1, ART_PX - 1)):
        if im.getpixel(corner) != marker:
            ImageDraw.floodfill(im, corner, marker, thresh=24)
    filled = ImageChops.difference(im, Image.new("RGB", im.size, marker)).convert("L").point(lambda v: 255 if v == 0 else 0)
    rgba = im.convert("RGBA")
    rgba.paste((255, 255, 255, 0), mask=filled)
    write(ROOT / "assets" / Path(path).name, rgba.quantize(128, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE))


# Sizes come from the bytes in memory: on Google Drive a stat straight after a
# write can still report the old file.
def write(out, im):
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    out.write_bytes(buf.getvalue())
    print("icons: wrote %s, %d bytes" % (out.relative_to(ROOT).as_posix(), len(buf.getvalue())))


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["sheet"] and len(a) == 2:
        sheet(a[1])
    elif a[:1] == ["art"] and len(a) == 2:
        art(a[1])
    elif a[:1] == ["one"] and len(a) == 3:
        save_icon(Image.open(a[1]), a[2])
    else:
        raise SystemExit(__doc__)
