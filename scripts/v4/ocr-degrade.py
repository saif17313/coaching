"""Rasterizes the benchmark PDF and makes phone-photo-like variants (dev-only).
Usage: python scripts/v4/ocr-degrade.py <dir>   (needs PyMuPDF and Pillow)"""
import sys, os, random
import pymupdf
from PIL import Image, ImageFilter, ImageEnhance

d = sys.argv[1] if len(sys.argv) > 1 else '.tmp-ocr-bench'
doc = pymupdf.open(os.path.join(d, 'pages.pdf'))
random.seed(7)
for i, page in enumerate(doc):
    pix = page.get_pixmap(dpi=200)
    img = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    base = os.path.join(d, f'page-{i+1:02d}-')
    img.save(base + 'clean.png')
    # Phone photo of a printed page: slight rotation, warm paper tint, mild blur, JPEG.
    photo = img.rotate(2.5, expand=True, fillcolor=(236, 230, 214), resample=Image.BICUBIC)
    photo = Image.blend(photo, Image.new('RGB', photo.size, (240, 232, 210)), 0.12)
    photo.filter(ImageFilter.GaussianBlur(0.8)).save(base + 'photo.jpg', quality=72)
    img.rotate(6, expand=True, fillcolor=(255, 255, 255), resample=Image.BICUBIC).save(base + 'rotated6.png')
    img.filter(ImageFilter.GaussianBlur(1.6)).save(base + 'blur.png')
    ImageEnhance.Contrast(img).enhance(0.35).save(base + 'lowcontrast.png')
    img.resize((img.width // 2, img.height // 2), Image.BILINEAR).save(base + 'lowres100dpi.png')
print('variants written to', d)
