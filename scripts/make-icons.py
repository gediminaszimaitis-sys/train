"""Draws the TRAIN icons (green square, white dumbbell). Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw

GREEN = (27, 110, 60)
WHITE = (255, 255, 255)


def icon(size: int, safe: float = 1.0, rounded: bool = False) -> Image.Image:
    img = Image.new("RGBA", (size, size), GREEN + (255,))
    d = ImageDraw.Draw(img)
    s = size * safe  # drawing area; maskable icons keep the glyph inside the central safe zone
    o = (size - s) / 2

    def box(x0, y0, x1, y1, r):
        d.rounded_rectangle((o + x0 * s, o + y0 * s, o + x1 * s, o + y1 * s), radius=r * s, fill=WHITE)

    cy = 0.5
    box(0.22, cy - 0.035, 0.78, cy + 0.035, 0.02)  # bar
    box(0.30, cy - 0.20, 0.38, cy + 0.20, 0.03)    # inner plates
    box(0.62, cy - 0.20, 0.70, cy + 0.20, 0.03)
    box(0.20, cy - 0.14, 0.27, cy + 0.14, 0.03)    # outer plates
    box(0.73, cy - 0.14, 0.80, cy + 0.14, 0.03)
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size, size), radius=size * 0.22, fill=255)
        img.putalpha(mask)
    return img


icon(192).save("public/icons/icon-192.png")
icon(512).save("public/icons/icon-512.png")
icon(512, safe=0.72).save("public/icons/icon-maskable-512.png")
icon(180).convert("RGB").save("public/icons/apple-touch-icon.png")  # iOS wants an opaque square
icon(1024).convert("RGB").save("assets/images/icon.png")
icon(48, rounded=True).save("assets/images/favicon.png")
