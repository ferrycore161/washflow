import type { BodyType, CarProfile } from '../domain/types';
import type { VehicleBody, VehicleGeneration, VehicleMake, VehicleModel } from '../domain/vehicles';
import { MAKES, type GenDef } from './vehicleData';

/**
 * Каталог автомобилей: данные из vehicleData.ts, разобранные в структуру
 * Марка → Модель → Поколение → Кузов. Используется в поиске и при восстановлении профиля.
 */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
/** Идентификатор из названия: латиница, цифры, дефисы (кириллица транслитерируется). */
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[а-яё]/g, (c) => CYR[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const BODY_TYPES: BodyType[] = ['hatchback', 'sedan', 'wagon', 'crossover', 'suv', 'minivan', 'pickup', 'coupe', 'van'];

/** `body[/вариант][:Подпись]`; `liftback` — хэтчбек с подписью «Лифтбек». */
export function parseBodies(spec: string): VehicleBody[] {
  return spec
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [head, label] = tok.split(':');
      const [rawBody, variant] = head.split('/');
      const liftback = rawBody === 'liftback';
      const body = (liftback ? 'hatchback' : rawBody) as BodyType;
      if (!BODY_TYPES.includes(body)) throw new Error(`Неизвестный кузов «${rawBody}» в «${spec}»`);
      const b: VehicleBody = { body };
      if (variant) b.variant = variant;
      if (label) b.label = label.replace(/_/g, ' ');
      else if (liftback) b.label = 'Лифтбек';
      return b;
    });
}

export function parseYears(years: string): { from: number; to: number | null } {
  const m = years.match(/^(\d{4})–(\d{4})?$/);
  if (!m) throw new Error(`Годы в формате «2015–2020» или «2015–»: ${years}`);
  return { from: Number(m[1]), to: m[2] ? Number(m[2]) : null };
}

function buildGeneration(modelId: string, [code, years, bodies, o = {}]: GenDef): VehicleGeneration {
  return {
    id: o.id ?? `${modelId}-${slug(code)}`,
    code,
    years,
    ...parseYears(years),
    bodies: parseBodies(bodies),
    ...(o.fl ? { facelift: true } : {}),
    ...(o.alias ? { alias: o.alias } : {}),
    ...(o.note ? { imageNote: o.note } : {}),
  };
}

export const VEHICLE_MAKES: VehicleMake[] = MAKES.map((mk) => {
  const makeId = slug(mk.name);
  return {
    id: makeId,
    name: mk.name,
    alias: mk.ru,
    country: mk.country,
    models: mk.models.map(([name, o, gens]) => {
      const id = `${makeId}-${slug(name)}`;
      return {
        id,
        make: mk.name,
        model: name,
        alias: [...(o.ru ?? []), ...(o.en ?? [])],
        generations: gens.map((g) => buildGeneration(id, g)),
        pop: o.pop ?? 0,
        popular: (o.pop ?? 0) >= 8,
      };
    }),
  };
});

export const VEHICLE_MODELS: VehicleModel[] = VEHICLE_MAKES.flatMap((m) => m.models);

const GEN_INDEX = new Map<string, { model: VehicleModel; generation: VehicleGeneration }>();
for (const m of VEHICLE_MODELS) for (const g of m.generations) GEN_INDEX.set(g.id, { model: m, generation: g });

export function findGeneration(generationId?: string): { model: VehicleModel; generation: VehicleGeneration } | undefined {
  return generationId ? GEN_INDEX.get(generationId) : undefined;
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-z0-9а-я]/g, '');

/**
 * Названия из старого списка моделей (до библиотеки поколений): модель + кузов.
 * Нужны, чтобы профили, сохранённые раньше, открывались на правильной модели.
 */
const LEGACY_NAMES: Record<string, { model: string; body?: BodyType; variant?: string; generation?: string }> = {
  'lada|vestasw': { model: 'lada-vesta', body: 'wagon' },
  'lada|vestaswcross': { model: 'lada-vesta', body: 'wagon', variant: 'cross' },
  'lada|grantaлифтбек': { model: 'lada-granta', body: 'hatchback' },
  'kia|ceedsw': { model: 'kia-ceed', body: 'wagon' },
  'volkswagen|poloлифтбек': { model: 'volkswagen-polo', body: 'hatchback', generation: 'volkswagen-polo-liftback' },
  'volkswagen|multivan': { model: 'volkswagen-transporter', body: 'minivan' },
  'skoda|octaviacombi': { model: 'skoda-octavia', body: 'wagon' },
  'mazda|3хэтчбек': { model: 'mazda-3', body: 'hatchback' },
  'renault|sanderostepway': { model: 'renault-sandero', body: 'hatchback', variant: 'stepway' },
  'mercedesbenz|gle': { model: 'mercedes-benz-m-class-gle' },
  'mercedesbenz|vclass': { model: 'mercedes-benz-v-class-viano' },
  'chevrolet|niva': { model: 'chevrolet-niva' },
};

export function findVehicleModel(make: string, modelName: string): VehicleModel | undefined {
  const mk = norm(make);
  const md = norm(modelName);
  const legacy = LEGACY_NAMES[`${mk}|${md}`];
  if (legacy) return VEHICLE_MODELS.find((m) => m.id === legacy.model);
  return VEHICLE_MODELS.find((m) => norm(m.make) === mk && (norm(m.model) === md || norm(m.make + m.model) === mk + md));
}

export interface ResolvedCar {
  model?: VehicleModel;
  generation?: VehicleGeneration;
  body: BodyType;
  variant?: string;
}

/**
 * Профиль → модель и поколение каталога. Поколение определяется только достоверно:
 * по сохранённому generationId, по коду поколения в поле «годы» или если у модели одно поколение.
 * Догадок по типу кузова нет — иначе показали бы чужое поколение.
 */
export function resolveCar(car: CarProfile): ResolvedCar {
  const savedId = car.generationId === 'bmw-3-series-g20' && car.body === 'wagon' ? 'bmw-3-series-g21' : car.generationId;
  const byId = findGeneration(savedId);
  if (byId) return { model: byId.model, generation: byId.generation, body: car.body, variant: car.bodyVariant };
  const legacy = LEGACY_NAMES[`${norm(car.make)}|${norm(car.model)}`];
  const model = findVehicleModel(car.make, car.model);
  if (!model) return { body: car.body, variant: car.bodyVariant };
  const body = legacy?.body ?? car.body;
  const variant = car.bodyVariant ?? legacy?.variant;
  const fits = (g: VehicleGeneration) => g.bodies.some((b) => b.body === body);
  let generation = legacy?.generation ? model.generations.find((g) => g.id === legacy.generation) : undefined;
  if (!generation && car.years) {
    const years = car.years.toLowerCase();
    generation = [...model.generations].sort((a, b) => b.code.length - a.code.length)
      .find((g) => fits(g) && new RegExp(`(^|[^a-z0-9])${g.code.toLowerCase()}([^a-z0-9]|$)`).test(years));
  }
  if (!generation && model.generations.length === 1 && fits(model.generations[0])) generation = model.generations[0];
  return { model, generation, body, variant };
}

/** Миграция старого профиля: дописывает поколение, только если оно определено однозначно. */
export function migrateCarProfile(car: CarProfile | null): CarProfile | null {
  if (!car) return car;
  const r = resolveCar(car);
  if (r.generation?.id && r.generation.id === car.generationId) return car;
  if (!r.model || !r.generation) return car;
  const b = r.generation.bodies.find((x) => x.body === r.body && (x.variant ?? undefined) === (r.variant ?? undefined))
    ?? r.generation.bodies.find((x) => x.body === r.body);
  if (!b) return car;
  return {
    ...car,
    make: r.model.make,
    model: r.model.model,
    body: b.body,
    ...(b.variant ? { bodyVariant: b.variant } : {}),
    generationId: r.generation.id,
    years: (car.generationId ? undefined : car.years) ?? `${r.generation.years} (${r.generation.code})`,
  };
}

export function catalogStats() {
  const gens = VEHICLE_MODELS.flatMap((m) => m.generations);
  return {
    makes: VEHICLE_MAKES.length,
    models: VEHICLE_MODELS.length,
    generations: gens.length,
    combos: gens.reduce((n, g) => n + g.bodies.length, 0),
  };
}
