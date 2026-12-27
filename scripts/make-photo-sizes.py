"""Make the phone-size copies and share pictures for public/archive/media.

Run once after adding a file there: python3 scripts/make-photo-sizes.py
<id>.webp -> <id>-480.webp, <id>-960.webp and, for real photographs used as
covers, share/<id>.jpg (1200x630, small enough for WhatsApp previews).
"""
import glob, os, re
from PIL import Image

os.makedirs('public/archive/media/share', exist_ok=True)
for path in sorted(glob.glob('public/archive/media/*.webp')):
    name = os.path.basename(path)[:-5]
    if not re.fullmatch(r'[0-9a-f]{64}', name):
        continue
    image = Image.open(path).convert('RGB')
    for width in (480, 960):
        out = f'public/archive/media/{name}-{width}.webp'
        if not os.path.exists(out):
            w = min(width, image.width)
            image.resize((w, round(image.height * w / image.width)), Image.LANCZOS).save(out, quality=76, method=6)
    share = f'public/archive/media/share/{name}.jpg'
    if not os.path.exists(share):
        scale = max(1200 / image.width, 630 / image.height)
        big = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
        left, top = (big.width - 1200) // 2, round((big.height - 630) * .45)
        big.crop((left, top, left + 1200, top + 630)).save(share, quality=80, optimize=True, progressive=True)
