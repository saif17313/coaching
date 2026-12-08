"""Benchmark helper: python scripts/v4/ocr-straighten.py <dir> dump | apply
dump  -> writes <file>.gray (800px grayscale) + gray.json for the JS estimator (src/shared/deskew.mjs)
apply -> reads angles.json and writes page-NN-<variant>-auto.png straightened by the estimated angle"""
import sys, os, json
from PIL import Image
d, mode = sys.argv[1], sys.argv[2]
files = sorted(f for f in os.listdir(d) if f.startswith('page-') and not f.endswith('-auto.png') and f.split('.')[-1] in ('png', 'jpg'))
if mode == 'dump':
    meta = {}
    for f in files:
        im = Image.open(os.path.join(d, f)).convert('L'); im.thumbnail((800, 800))
        open(os.path.join(d, f + '.gray'), 'wb').write(im.tobytes()); meta[f] = im.size
    json.dump(meta, open(os.path.join(d, 'gray.json'), 'w'))
else:
    angles = json.load(open(os.path.join(d, 'angles.json')))
    for f, a in angles.items():
        im = Image.open(os.path.join(d, f)).convert('RGB')
        im.rotate(-a, expand=True, fillcolor=(255, 255, 255), resample=Image.BICUBIC).save(os.path.join(d, f.rsplit('.', 1)[0] + '-auto.png'))
    print('straightened', len(angles))
