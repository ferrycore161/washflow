import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, PenLine, Search, Trash2, X } from 'lucide-react';
import { BackHeader, toast } from '../components/ui';
import { CarImage, CAR_MANIFEST, selectionFromCar, type CarSelection } from '../components/CarImage';
import { useStore } from '../store/useStore';
import { BODY_LABEL } from '../domain/equipment';
import { CAR_COLORS, resolveCarImage, type CarColorKey } from '../domain/vehicles';
import { VEHICLE_MODELS, findGeneration } from '../data/vehicleCatalog';
import { failedSearchSummary, normalizeQuery, popularModels, searchVehicles, type VehicleHit } from '../data/vehicleSearch';
import { track } from '../lib/analytics';
import type { BodyType, CarProfile } from '../domain/types';
import '../styles/car.css';

const BODIES = Object.keys(BODY_LABEL) as BodyType[];

const POPULAR = popularModels(24);

function resultSelection({ model, generation, body }: Omit<VehicleHit, 'score'>) {
  const matches = (b: { body: BodyType; variant?: string }) => !!body && b.body === body.body && b.variant === body.variant;
  const gen = generation ?? model.generations.find((g) => g.bodies.some(matches)) ?? model.generations[0];
  return { gen, body: gen.bodies.find(matches) ?? gen.bodies[0] };
}

export function CarScreen() {
  const nav = useNavigate();
  const { car, setCar } = useStore();
  const initial = selectionFromCar(car);
  const initialGen = findGeneration(initial.generationId);

  const [modelId, setModelId] = useState<string | undefined>(initialGen?.model.id);
  const [generationId, setGenerationId] = useState<string | undefined>(initial.generationId);
  const [body, setBody] = useState<BodyType>(car?.body ?? 'sedan');
  const [variant, setVariant] = useState<string | undefined>(car?.bodyVariant);
  const [color, setColor] = useState<CarColorKey>(initial.color ?? 'black');
  const [engine, setEngine] = useState(car?.engine ?? '');
  const [manual, setManual] = useState(!!car && !initialGen);
  const [make, setMake] = useState(car?.make ?? '');
  const [modelName, setModelName] = useState(car?.model ?? '');
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const lastSearch = useRef('');

  const vehicle = VEHICLE_MODELS.find((v) => v.id === modelId);
  const generation = vehicle?.generations.find((g) => g.id === generationId);
  const selection: CarSelection = { generationId: manual ? undefined : generationId, body, variant, color };
  const image = resolveCarImage(CAR_MANIFEST, selection);
  const asset = image.asset;
  const colors = CAR_COLORS;
  const colorName = CAR_COLORS.find((c) => c.key === color)?.name ?? '';
  const query = normalizeQuery(q);
  const results = useMemo(() => searchVehicles(query, 12), [query]);

  useEffect(() => {
    if (!query) {
      lastSearch.current = '';
      return;
    }
    if (query.length < 2) return;
    const timeout = window.setTimeout(() => {
      if (lastSearch.current === query) return;
      lastSearch.current = query;
      track('vehicle_search', { results: results.length === 0 ? '0' : results.length === 1 ? '1' : '2+' });
      if (!results.length) track('vehicle_search_failed', failedSearchSummary(query));
    }, 850);
    return () => window.clearTimeout(timeout);
  }, [query, results]);

  const pickVehicle = (hit: Omit<VehicleHit, 'score'>) => {
    const { gen, body: b } = resultSelection(hit);
    if (query && lastSearch.current !== query) {
      lastSearch.current = query;
      track('vehicle_search', { results: results.length === 1 ? '1' : '2+' });
    }
    if (modelId !== hit.model.id || generationId !== gen.id || body !== b.body || variant !== b.variant) setEngine('');
    setManual(false);
    setModelId(hit.model.id);
    setGenerationId(gen.id);
    setBody(b.body);
    setVariant(b.variant);
    setQ('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pickGeneration = (gid: string) => {
    const gen = vehicle!.generations.find((g) => g.id === gid)!;
    if (gid !== generationId) setEngine('');
    setGenerationId(gid);
    const keep = gen.bodies.find((b) => b.body === body && b.variant === variant) ?? gen.bodies.find((b) => b.body === body);
    const b = keep ?? gen.bodies[0];
    setBody(b.body);
    setVariant(b.variant);
  };

  const save = () => {
    let profile: CarProfile;
    if (!manual && vehicle && generation) {
      profile = {
        make: vehicle.make,
        model: vehicle.model,
        body,
        bodyVariant: variant,
        generationId: generation.id,
        years: `${generation.years} (${generation.code})`,
        color: colorName,
        colorKey: color,
        engine: engine.trim() || undefined,
      };
    } else {
      if (!make.trim()) return toast('Укажите марку');
      profile = { make: make.trim(), model: modelName.trim(), body, color: colorName, colorKey: color, engine: engine.trim() || undefined };
    }
    const details = generation && !manual && vehicle ? { model: vehicle.id, generation: generation.id } : { manual: true };
    if (!car) track('vehicle_added', details);
    else if (['make', 'model', 'generationId', 'body', 'bodyVariant'].some((key) => car[key as keyof CarProfile] !== profile[key as keyof CarProfile])) {
      track('vehicle_changed', details);
    }
    if (manual) track('vehicle_manual_entry');
    setCar(profile);
    toast('Автомобиль сохранён');
    nav(-1);
  };

  const title = manual ? `${make} ${modelName}`.trim() || 'Мой автомобиль' : vehicle ? `${vehicle.make} ${vehicle.model}` : 'Выберите автомобиль';
  const bodyLabel = generation?.bodies.find((b) => b.body === body && b.variant === variant)?.label ?? BODY_LABEL[body];

  return (
    <div className="screen no-tabbar car-screen">
      <BackHeader title="Мой автомобиль" />

      <section className="car-stage" aria-live="polite">
        <div className="car-stage-img">
          <CarImage selection={selection} width={360} paintName={colorName} eager />
        </div>
        <div className="car-stage-meta">
          <div className="h2 car-stage-title" data-testid="car-title">{title}</div>
          <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>
            {[generation && !manual ? `${generation.code} · ${generation.years}` : null, bodyLabel, asset?.trimLabel, colorName].filter(Boolean).join(' · ')}
          </div>
          {!asset && (vehicle || manual) && (
            <div className="car-stage-note">
              Иллюстрация по типу кузова — изображения этой модели пока нет.{generation?.imageNote ? ` ${generation.imageNote}.` : ''}
            </div>
          )}
          {asset && generation?.imageNote && <div className="car-stage-note">{generation.imageNote}</div>}
          {image.colorUnavailable && (
            <div className="car-stage-note">Изображение в другом цвете. В профиле сохранится цвет «{colorName}».</div>
          )}
          {asset?.sourceUrl && (
            <p className="car-stage-note">
              <a className="src-link" href={asset.sourceUrl} target="_blank" rel="noreferrer" title={asset.source}>{asset.imageKind === 'render' ? 'Референс' : 'Фото и автор'}</a>
              {' · '}
              <a href={asset.licenseUrl} target="_blank" rel="noreferrer">{asset.license}</a>
              <span className="car-credit">{asset.source}</span>
            </p>
          )}
        </div>
      </section>

      {vehicle && !manual && (
        <div className="stack" style={{ marginTop: 18 }}>
          {vehicle.generations.length > 1 && (
            <div className="field">
              <span>Поколение</span>
              <div className="chips" style={{ margin: 0, padding: 0, flexWrap: 'wrap' }}>
                {vehicle.generations.map((g) => (
                  <button key={g.id} className="chip" aria-pressed={g.id === generationId} onClick={() => pickGeneration(g.id)}>
                    {g.code}{/^bmw-3-series-g2[08](-lci)?$/.test(g.id) && (g.facelift ? ' · Рестайлинг' : ' · Дорестайлинг')}{' '}
                    <span className="muted" style={{ fontWeight: 500 }}>{g.years}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {generation && generation.bodies.length > 1 && (
            <div className="field">
              <span>Кузов</span>
              <div className="chips" style={{ margin: 0, padding: 0, flexWrap: 'wrap' }}>
                {generation.bodies.map((b) => (
                  <button
                    key={b.body + (b.variant ?? '')}
                    className="chip"
                    aria-pressed={b.body === body && b.variant === variant}
                    onClick={() => {
                      setBody(b.body);
                      setVariant(b.variant);
                    }}
                  >
                    {b.label ?? BODY_LABEL[b.body]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {manual && (
        <div className="stack" style={{ marginTop: 18 }}>
          <div className="grid-2">
            <label className="field"><span>Марка</span><input className="input" value={make} onChange={(e) => setMake(e.target.value)} /></label>
            <label className="field"><span>Модель</span><input className="input" value={modelName} onChange={(e) => setModelName(e.target.value)} /></label>
          </div>
          <div className="field">
            <span>Кузов</span>
            <div className="chips" style={{ margin: 0, padding: 0, flexWrap: 'wrap' }}>
              {BODIES.map((b) => (
                <button key={b} className="chip" aria-pressed={body === b} onClick={() => setBody(b)}>{BODY_LABEL[b]}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {(vehicle || manual) && (
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="field">
            <span>Цвет · {colorName}</span>
            <div className="car-swatches" role="radiogroup" aria-label="Цвет">
              {colors.map((c) => (
                <button
                  key={c.key}
                  role="radio"
                  aria-checked={c.key === color}
                  aria-label={c.name}
                  className="car-swatch"
                  style={{ ['--sw' as string]: c.hex }}
                  onClick={() => setColor(c.key)}
                >
                  {c.key === color && <Check size={16} />}
                  {asset && asset.colors[c.key] && c.key !== color && <span className="car-swatch-ready" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Двигатель (необязательно)</span>
            <input className="input" value={engine} placeholder="Например, 2.0 л" onChange={(e) => setEngine(e.target.value)} />
          </label>
          <button className="btn btn-primary block" style={{ minHeight: 58 }} onClick={save} data-testid="car-save">
            <Check size={20} /> Сохранить
          </button>
        </div>
      )}

      <div className="eyebrow" style={{ margin: '24px 0 10px' }}>Сменить автомобиль</div>
      <div className="search">
        <Search size={20} />
        <input className="input" placeholder="Марка, модель или код: «BMW G28»" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск автомобиля" data-testid="car-search" />
        {q && (
          <button className="clear" aria-label="Очистить" onClick={() => setQ('')}>
            <X size={18} />
          </button>
        )}
      </div>

      {q.trim() && (
        <div className="car-results">
          {results.map((hit) => {
            const { gen, body: b } = resultSelection(hit);
            return (
              <button key={hit.model.id} className="car-result" onClick={() => pickVehicle(hit)}>
                <span className="car-result-art">
                  <CarImage selection={{ generationId: gen.id, body: b.body, variant: b.variant }} width={92} />
                </span>
                <span className="car-result-text">
                  <b>{hit.model.make} {hit.model.model}</b>
                  <small>{gen.code} · {b.label ?? BODY_LABEL[b.body]}</small>
                </span>
              </button>
            );
          })}
          {results.length === 0 && <p className="muted" style={{ padding: '6px 4px' }}>Не нашли — введите вручную ниже.</p>}
        </div>
      )}

      {!q.trim() && (
        <>
          <div className="eyebrow" style={{ margin: '14px 0 10px' }}>Популярные</div>
          <div className="car-popular">
            {POPULAR.slice(0, showAll ? undefined : 8).map((v) => {
              const gen = v.generations[0];
              const b = gen.bodies[0];
              return (
                <button key={v.id} className={`car-pop ${v.id === modelId && !manual ? 'on' : ''}`} onClick={() => pickVehicle({ model: v })} data-testid="car-pop">
                  <CarImage selection={{ generationId: gen.id, body: b.body, variant: b.variant }} width={132} />
                  <b>{v.make} {v.model}</b>
                  <span>{gen.code}</span>
                </button>
              );
            })}
          </div>
          {!showAll && POPULAR.length > 8 && (
            <button className="btn btn-secondary block" style={{ marginTop: 10 }} onClick={() => setShowAll(true)}>
              Больше популярных моделей
            </button>
          )}
        </>
      )}

      {!manual && (
        <button className="btn btn-ghost block" style={{ marginTop: 10 }} onClick={() => { setManual(true); setModelId(undefined); setGenerationId(undefined); setVariant(undefined); }}>
          <PenLine size={16} /> Моей машины нет в списке
        </button>
      )}
      {car && (
        <button className="btn btn-danger block" style={{ marginTop: 10 }} onClick={() => { setCar(null); toast('Автомобиль удалён'); nav(-1); }}>
          <Trash2 size={18} /> Удалить автомобиль
        </button>
      )}
    </div>
  );
}
