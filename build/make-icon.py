from PIL import Image, ImageDraw

S = 1024
BG = (20, 23, 28, 255)
BORDER = (42, 49, 58, 255)
ACCENT = (20, 184, 166, 255)

img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# rounded tile
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.16), fill=BG, outline=BORDER, width=max(2, int(S * 0.006)))

# QR-like glyph: three finder patterns plus three data modules
def finder(x, y, size):
    stroke = int(size * 0.19)
    d.rectangle([x, y, x + size, y + size], outline=ACCENT, width=stroke)
    inner = int(size * 0.33)
    off = (size - inner) // 2
    d.rectangle([x + off, y + off, x + off + inner, y + off + inner], fill=ACCENT)

glyph = int(S * 0.60)
pad = (S - glyph) // 2
cell = glyph // 2 - int(glyph * 0.06)
finder(cell=0, x=pad, y=pad, size=cell) if False else None

gap = int(glyph * 0.12)
f1 = (pad, pad, cell)
f2 = (pad + cell + gap, pad, cell)
f3 = (pad, pad + cell + gap, cell)
for (x, y, s) in (f1, f2, f3):
    finder(x, y, s)

# data modules bottom-right block
mod = int(cell * 0.30)
bx = pad + cell + gap
by = pad + cell + gap
d.rectangle([bx, by, bx + mod, by + mod], fill=ACCENT)
d.rectangle([bx + mod * 2, by, bx + mod * 2 + mod, by + mod], fill=ACCENT)
d.rectangle([bx, by + mod * 2, bx + mod, by + mod * 2 + mod], fill=ACCENT)

img.save('build/icon.png')
img.resize((512, 512), Image.LANCZOS).save('build/icon-512.png')
sizes = [16, 24, 32, 48, 64, 128, 256]
img.resize((256, 256), Image.LANCZOS).save('build/icon.ico', sizes=[(s, s) for s in sizes])
print('icon written')
