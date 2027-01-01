import { useEffect, useState } from 'react';
import manifestJson from '../data/carAssets.json';
import { colorByName, resolveCarImage, type CarAssetManifest, type CarColorKey } from '../domain/vehicles';
import type { BodyType, CarProfile } from '../domain/types';
import { recolored } from '../lib/recolor';
import { CarArt, carPaintFromName } from './art/CarArt';

export const CAR_MANIFEST = manifestJson as unknown as CarAssetManifest;

export interface CarSelection {
  generationId?: string;
  body: BodyType;
  variant?: string;
  color?: CarColorKey;
}

/** Выбор для изображения из профиля. Поколение — только сохранённое (старые профили мигрируются при запуске). */
export function selectionFromCar(car: CarProfile | null | undefined): CarSelection {
  if (!car) return { body: 'sedan' };
  const color = (car.colorKey as CarColorKey | undefined) ?? colorByName(car.color)?.key;
  return { generationId: car.generationId, body: car.body, variant: car.bodyVariant, color };
}

const url = (path: string) => import.meta.env.BASE_URL + path.replace(/^\//, '');

/**
 * Иллюстрация автомобиля: точное изображение модели/поколения/кузова, иначе — иллюстрация по типу кузова.
 * Цвет — готовый файл, либо перекраска кузова по маске (стёкла, фары, решётка, колёса и блики не меняются).
 * Смена машины или цвета — плавная (кроссфейд).
 */
export function CarImage({
  selection,
  width,
  paintName,
  alt = '',
  className = '',
  eager = false,
}: {
  selection: CarSelection;
  width: number;
  paintName?: string;
  alt?: string;
  className?: string;
  eager?: boolean;
}) {
  const r = resolveCarImage(CAR_MANIFEST, selection);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tinted, setTinted] = useState<{ key: string; src: string } | null>(null);
  const tintKey = r.recolor && r.asset ? `${r.asset.assetId}:${r.recolor}` : null;

  const path = r.src;
  const mask = r.asset?.mask;
  const assetId = r.asset?.assetId;
  const color = r.recolor;
  useEffect(() => {
    if (!tintKey || !assetId || !mask || !path || !color) return;
    let alive = true;
    recolored(assetId, url(path), url(mask), color)
      .then((src) => { if (alive) setTinted({ key: tintKey, src }); })
      .catch(() => { if (alive) setTinted(null); });
    return () => { alive = false; };
  }, [assetId, color, mask, path, tintKey]);

  if (r.kind === 'fallback' || !r.src || failed === r.src) {
    return (
      <span className={`car-image fallback ${className}`} style={{ width: '100%', maxWidth: width }}>
        <CarArt width={width} body={selection.body} paint={carPaintFromName(paintName)} key={`${selection.body}-${paintName}`} />
      </span>
    );
  }
  const a = r.asset!;
  // пока перекраска готовится — исходное изображение (обычно доли секунды)
  const src = tintKey && tinted?.key === tintKey ? tinted.src : url(r.src);
  return (
    <span className={`car-image ${a.sourceUrl && a.imageKind !== 'render' ? 'photo' : ''} ${className}`} style={{ width: '100%', maxWidth: width, aspectRatio: `${a.width} / ${a.height}` }}>
      <img
        key={src}
        src={src}
        alt={alt}
        width={a.width}
        height={a.height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={loaded === src ? 'in' : ''}
        onLoad={() => setLoaded(src)}
        onError={() => src.startsWith('data:') ? setTinted(null) : setFailed(r.src!)}
      />
    </span>
  );
}
