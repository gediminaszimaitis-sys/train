"""Draws the TRAIN icons (variant A: dark square, lime "T", muted "E"; Space Grotesk Bold). Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw, ImageFont

BG = (17, 19, 18)        # #111312
LIME = (200, 240, 49)    # #C8F031
MUTED = (138, 145, 140)  # #8A918C
FONT = "assets/fonts/SpaceGrotesk_700Bold.ttf"


def glyph(size: int, scale: float, colors=(LIME, MUTED)) -> Image.Image:
    """The "TE" mark on a transparent square of `size`; `scale` is the glyph height as a share of `size`."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    font = ImageFont.truetype(FONT, int(size * scale / 0.72))  # cap height of the font is about 0.72 em
    track = -0.03 * font.size
    wt = d.textlength("T", font=font)
    we = d.textlength("E", font=font)
    total = wt + we + track
    # centre by the real ink of the letters, not by the font's line box
    bt = d.textbbox((0, 0), "T", font=font)
    be = d.textbbox((0, 0), "E", font=font)
    top = min(bt[1], be[1])
    bottom = max(bt[3], be[3])
    x = (size - total) / 2
    y = (size - (bottom - top)) / 2 - top
    d.text((x, y), "T", font=font, fill=colors[0] + (255,))
    d.text((x + wt + track, y), "E", font=font, fill=colors[1] + (255,))
    return layer


def icon(size: int, scale: float = 0.40, rounded: bool = False) -> Image.Image:
    img = Image.new("RGBA", (size, size), BG + (255,))
    img.alpha_composite(glyph(size, scale))
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size, size), radius=size * 0.22, fill=255)
        img.putalpha(mask)
    return img


icon(192).save("public/icons/icon-192.png")
icon(512).save("public/icons/icon-512.png")
icon(512, scale=0.40 * 0.72).save("public/icons/icon-maskable-512.png")  # the glyph stays inside the central safe zone
icon(180).convert("RGB").save("public/icons/apple-touch-icon.png")  # iOS wants an opaque square and rounds it itself
icon(1024).convert("RGB").save("assets/images/icon.png")
icon(64, scale=0.52, rounded=True).save("assets/images/favicon.png")  # small: the letters are bigger so they stay readable
# Android adaptive icon: 108 dp canvas, the visible circle/squircle is the middle 66 %
Image.new("RGBA", (1024, 1024), BG + (255,)).save("assets/images/android-icon-background.png")
glyph(1024, 0.40 * 0.66).save("assets/images/android-icon-foreground.png")
glyph(1024, 0.40 * 0.66, colors=((255, 255, 255), (255, 255, 255))).save("assets/images/android-icon-monochrome.png")
# splash: the mark alone on the splash colour (see app.json)
glyph(1024, 0.40).save("assets/images/splash-icon.png")
