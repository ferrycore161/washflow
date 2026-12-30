import { CAR_COLORS, type CarColorKey } from '../domain/vehicles';

type RGB = [number, number, number];
const cache = new Map<string, Promise<string>>();
const MAX_CACHED_COLORS = 16;

/** Графитовый рендер в среднем тоне соответствует цвету палитры; тени и блики остаются на концах шкалы. */
function colorTable(color: CarColorKey): RGB[] {
  const hex = CAR_COLORS.find((c) => c.key === color)!.hex;
  const rgb = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  return Array.from({ length: 256 }, (_, luminance) => rgb.map((channel) =>
    luminance <= 64 ? channel * luminance / 64 : channel + (255 - channel) * ((luminance - 64) / 191),
  ) as RGB);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Не загрузилось: ${src}`));
    img.src = src;
  });
}

/** Применяет таблицу цвета к пикселям RGBA по маске (0…255). Вынесено для тестов. */
export function applyLut(px: Uint8ClampedArray, mask: Uint8ClampedArray, lut: RGB[]) {
  const steps = lut.length;
  const scale = (steps - 1) / 255;
  for (let i = 0; i < px.length; i += 4) {
    const m = mask[i] / 255;
    if (m <= 0.004 || px[i + 3] === 0) continue;
    const l = ((px[i] + px[i + 1] + px[i + 2]) / 3) * scale;
    const k = Math.min(steps - 2, Math.floor(l));
    const f = l - k;
    const a = lut[k];
    const b = lut[k + 1];
    for (let c = 0; c < 3; c++) {
      const v = a[c] + (b[c] - a[c]) * f;
      px[i + c] = px[i + c] * (1 - m) + v * m;
    }
  }
}

/** Цвет применяется только там, где маска отмечает окрашенные детали. */
export function recolored(assetId: string, baseUrl: string, maskUrl: string, color: CarColorKey): Promise<string> {
  const key = `${assetId}:${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const lut = colorTable(color);
  const job = (async () => {
    const [base, mask] = await Promise.all([loadImage(baseUrl), loadImage(maskUrl)]);
    const w = base.naturalWidth;
    const h = base.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D недоступен');
    ctx.drawImage(mask, 0, 0, w, h);
    const m = ctx.getImageData(0, 0, w, h).data;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(base, 0, 0);
    const img = ctx.getImageData(0, 0, w, h);
    applyLut(img.data, m, lut);
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.88);
  })();
  cache.set(key, job);
  if (cache.size > MAX_CACHED_COLORS) cache.delete(cache.keys().next().value!);
  job.catch(() => cache.delete(key));
  return job;
}
