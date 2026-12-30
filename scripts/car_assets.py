"""
Подготовка изображений автомобилей для WASHFLOW.

Вход:  car-src/<assetId>/<color>.png — PNG с прозрачным фоном (ракурс 3/4 спереди),
       car-src/<assetId>/meta.json  — {"source": "...", "license": "..."} (необязательно).
Выход: public/cars/<assetId>/<color>.webp и манифест src/data/carAssets.json.

Единая композиция: машина обрезается по непрозрачным пикселям, вписывается
в холст 960×540 с одинаковыми полями и общей «линией земли», чтобы все модели
стояли одинаково и плавно сменяли друг друга.

    python scripts/car_assets.py            # обработать всё
    python scripts/car_assets.py mazda-6-gj-sedan
"""
import json
import sys
from datetime import date
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'car-src'
OUT = ROOT / 'public' / 'cars'
MANIFEST = ROOT / 'src' / 'data' / 'carAssets.json'

W, H = 960, 540
MAX_W, MAX_H = 900, 470  # габарит машины на холсте
GROUND = 512  # нижняя точка колёс
COLORS = ['graphite', 'black', 'white', 'silver', 'gray', 'blue', 'red', 'green', 'brown', 'beige', 'orange']
BODIES = ['sedan', 'hatchback', 'wagon', 'crossover', 'suv', 'minivan', 'pickup', 'coupe', 'van']


def normalize(img: Image.Image, mirror: bool = False) -> Image.Image:
    img = img.convert('RGBA')
    if mirror:  # единое направление: все машины носом влево
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    bbox = img.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox()
    if not bbox:
        raise ValueError('пустое изображение')
    car = img.crop(bbox)
    k = min(MAX_W / car.width, MAX_H / car.height)
    car = car.resize((round(car.width * k), round(car.height * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.paste(car, ((W - car.width) // 2, GROUND - car.height), car)
    return canvas


def parse_asset_id(asset_id: str):
    """mazda-6-gj-sedan → (generationId, body, variant)."""
    parts = asset_id.split('-')
    for i in range(len(parts) - 1, 0, -1):
        if parts[i] in BODIES:
            gen = '-'.join(parts[:i])
            variant = '-'.join(parts[i + 1:]) or None
            return gen, parts[i], variant
    raise ValueError(f'в id нет типа кузова: {asset_id}')


def paint_mask(base: Image.Image, red: Image.Image, blue: Image.Image) -> Image.Image:
    # Допускаются только совмещённые рендеры одной машины с одинаковым освещением.
    if base.size != red.size or base.size != blue.size:
        raise ValueError('размеры цветовых рендеров не совпадают')
    warm = ImageChops.subtract(red.getchannel('R'), blue.getchannel('R')).point(
        lambda value: max(0, min(255, (value - 28) * 9))
    )
    cool = ImageChops.subtract(blue.getchannel('B'), red.getchannel('B')).point(
        lambda value: max(0, min(255, (value - 22) * 11))
    )
    mask = ImageChops.lighter(warm, cool).filter(ImageFilter.MedianFilter(3))
    return ImageChops.multiply(mask, base.getchannel('A')).filter(ImageFilter.GaussianBlur(0.55))


def main(only: list[str]):
    manifest = json.loads(MANIFEST.read_text(encoding='utf-8')) if MANIFEST.exists() else {}
    dirs = sorted(d for d in SRC.iterdir() if d.is_dir()) if SRC.exists() else []
    for d in dirs:
        if only and d.name not in only:
            continue
        gen, body, variant = parse_asset_id(d.name)
        meta = json.loads((d / 'meta.json').read_text(encoding='utf-8')) if (d / 'meta.json').exists() else {}
        colors = {}
        size_total = 0
        for c in COLORS:
            f = d / f'{c}.png'
            if not f.exists():
                continue
            out_dir = OUT / d.name
            out_dir.mkdir(parents=True, exist_ok=True)
            out = out_dir / f'{c}.webp'
            img = normalize(Image.open(f), bool(meta.get('mirror')))
            # после отражения возвращаем надписи (эмблемы) в читаемый вид: участки в координатах холста
            for box in meta.get('unmirrorBoxes', []):
                patch = img.crop(tuple(box)).transpose(Image.FLIP_LEFT_RIGHT)
                img.paste(patch, tuple(box[:2]))
            img.save(out, 'WEBP', quality=82, method=6)
            colors[c] = f'cars/{d.name}/{c}.webp'
            size_total += out.stat().st_size
        if not colors:
            print(f'  ! {d.name}: нет PNG')
            continue
        default = meta.get('defaultColor') or ('black' if 'black' in colors else next(iter(colors)))
        mask_meta = {}
        if meta.get('paintMask'):
            required = {'graphite', 'red', 'blue'}
            if not required <= colors.keys():
                raise ValueError(f'{d.name}: маска требует графитовый, красный и синий рендеры')
            with Image.open(out_dir / 'graphite.webp') as base, \
                 Image.open(out_dir / 'red.webp') as red, \
                 Image.open(out_dir / 'blue.webp') as blue:
                mask = paint_mask(base.convert('RGBA'), red.convert('RGB'), blue.convert('RGB'))
            mask.save(out_dir / 'mask.webp', 'WEBP', lossless=True, method=6)
            mask_meta = {'base': 'graphite', 'mask': f'cars/{d.name}/mask.webp'}
        manifest[d.name] = {
            'assetId': d.name,
            'generationId': gen,
            'body': body,
            **({'variant': variant} if variant else {}),
            'colors': colors,
            'defaultColor': default,
            **mask_meta,
            'width': W,
            'height': H,
            'source': meta.get('source', ''),
            'license': meta.get('license', ''),
            'createdAt': meta.get('createdAt', date.today().isoformat()),
            **({'mirrored': True} if meta.get('mirror') else {}),
        }
        print(f'  ✓ {d.name}: {len(colors)} цв., {size_total // 1024} КБ')
    MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'Манифест: {len(manifest)} ассетов')


if __name__ == '__main__':
    main(sys.argv[1:])
