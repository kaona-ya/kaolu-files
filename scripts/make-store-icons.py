#!/usr/bin/env python3
"""Microsoft Store (MSIX) tile and logo assets for Kaolu Files.

Writes build/appx/*.png from the canonical icon master (build/kaona-orb-master-512.png).
electron-builder copies every file of build/appx into the package's assets folder and
indexes it in resources.pri (MRT naming: scale-, targetsize- and altform- qualifiers).

Every image has rounded corners on a transparent background, and the manifest declares a
transparent BackgroundColor: Windows then draws the icon as it is, without a coloured square.

  StoreLogo          50 x 50     (Store listing, package logo)
  Square44x44Logo    44 x 44     (Start list, app list)
  SmallTile          71 x 71
  Square150x150Logo 150 x 150    (medium Start tile)
  Wide310x150Logo   310 x 150    (wide tile)
  LargeTile         310 x 310

  Square44x44Logo.targetsize-N                        plated form
  Square44x44Logo.targetsize-N_altform-unplated       taskbar, Alt+Tab, dark theme
  Square44x44Logo.targetsize-N_altform-lightunplated  the same places, light theme

Without the two "unplated" forms, Windows puts the icon on a plate in the taskbar.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "build" / "kaona-orb-master-512.png"
OUT = ROOT / "build" / "appx"

# Same corner as the other icons of the app (scripts/make-icons.py).
CORNER = 0.2237
SUPERSAMPLE = 4

ASSETS = {
    "StoreLogo": (50, 50),
    "Square44x44Logo": (44, 44),
    "SmallTile": (71, 71),
    "Square150x150Logo": (150, 150),
    "Wide310x150Logo": (310, 150),
    "LargeTile": (310, 310),
}
TARGET_SIZES = (16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256)
TARGET_FORMS = ("", "_altform-unplated", "_altform-lightunplated")


def rounded(master: Image.Image, size: int) -> Image.Image:
    """The icon at this size; its corners are cut at the final size, so they stay sharp."""
    big = size * SUPERSAMPLE
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=round(big * CORNER), fill=255)
    icon = master.convert("RGB").resize((size, size), Image.LANCZOS).convert("RGBA")
    icon.putalpha(mask.resize((size, size), Image.LANCZOS))
    clear = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    return Image.composite(icon, clear, icon.getchannel("A").point(lambda a: 255 if a else 0))


def render(master: Image.Image, w: int, h: int) -> Image.Image:
    """Square sizes: the whole icon. Wide: the icon in the middle of a transparent tile."""
    icon = rounded(master, min(w, h))
    if w == h:
        return icon
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.paste(icon, ((w - icon.width) // 2, (h - icon.height) // 2))
    return canvas


def main() -> None:
    master = Image.open(MASTER).convert("RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    for name, (w, h) in ASSETS.items():
        render(master, w, h).save(OUT / f"{name}.png", optimize=True)
        render(master, w * 2, h * 2).save(OUT / f"{name}.scale-200.png", optimize=True)
        count += 2
    for size in TARGET_SIZES:
        icon = rounded(master, size)
        for form in TARGET_FORMS:
            icon.save(OUT / f"Square44x44Logo.targetsize-{size}{form}.png", optimize=True)
            count += 1
    print(f"{count} Store assets written to {OUT}")


if __name__ == "__main__":
    main()
