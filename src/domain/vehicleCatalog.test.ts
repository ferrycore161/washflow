import manifest from '../data/carAssets.json';
import { catalogStats, findGeneration, migrateCarProfile, parseBodies, resolveCar, VEHICLE_MAKES, VEHICLE_MODELS } from '../data/vehicleCatalog';
import { detectMake, popularModels, searchVehicles, swapLayout } from '../data/vehicleSearch';
import { assetIdFor, type CarAssetManifest } from './vehicles';

const top = (q: string) => {
  const h = searchVehicles(q, 5)[0];
  return h ? `${h.model.make} ${h.model.model}${h.generation ? ` ${h.generation.code}` : ''}` : '—';
};

describe('каталог автомобилей: объём и целостность', () => {
  it('не меньше 40 марок, 250 моделей и 500 сочетаний поколение × кузов', () => {
    const s = catalogStats();
    expect(s.makes).toBeGreaterThanOrEqual(40);
    expect(s.models).toBeGreaterThanOrEqual(250);
    expect(s.combos).toBeGreaterThanOrEqual(500);
  });

  it('охвачены российские, корейские, японские, европейские, китайские и американские марки', () => {
    const names = new Set(VEHICLE_MAKES.map((m) => m.name));
    for (const n of ['Lada', 'УАЗ', 'ГАЗ', 'Москвич', 'Kia', 'Hyundai', 'Genesis', 'SsangYong', 'Toyota', 'Mazda', 'Nissan', 'Mitsubishi',
      'Honda', 'Subaru', 'Suzuki', 'Lexus', 'Infiniti', 'Volkswagen', 'Skoda', 'BMW', 'Mercedes-Benz', 'Audi', 'Porsche', 'Opel', 'Renault',
      'Peugeot', 'Citroen', 'Volvo', 'Haval', 'Geely', 'Chery', 'Changan', 'Exeed', 'Omoda', 'Jaecoo', 'Tank', 'Jetour', 'GAC', 'BYD',
      'Zeekr', 'Li Auto', 'Ford', 'Chevrolet', 'Jeep', 'Cadillac'])
      expect(names.has(n), n).toBe(true);
  });

  it('идентификаторы уникальны и стабильны', () => {
    const ids = new Set<string>();
    for (const m of VEHICLE_MODELS) {
      expect(ids.has(m.id), m.id).toBe(false);
      ids.add(m.id);
      expect(m.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      for (const g of m.generations) {
        expect(ids.has(g.id), g.id).toBe(false);
        ids.add(g.id);
        expect(g.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }
    }
  });

  it('поколения, на которые ссылаются сохранённые профили и изображения, на месте', () => {
    const legacy = [
      'mazda-6-gj', 'mazda-6-gh', 'mazda-3-bp', 'mazda-3-bm', 'mazda-cx-5-kf', 'mazda-cx-5-ke', 'kia-rio-iv', 'kia-rio-iii', 'kia-k5-dl3',
      'kia-seltos-sp2', 'kia-sportage-nq5', 'kia-sportage-ql', 'kia-ceed-cd', 'hyundai-solaris-hcr', 'hyundai-solaris-rb', 'hyundai-elantra-cn7',
      'hyundai-elantra-ad', 'hyundai-sonata-dn8', 'hyundai-tucson-nx4', 'hyundai-tucson-tl', 'toyota-camry-xv70', 'toyota-camry-xv50',
      'toyota-corolla-e210', 'toyota-corolla-e180', 'toyota-rav4-xa50', 'toyota-rav4-xa40', 'toyota-land-cruiser-200', 'toyota-land-cruiser-300',
      'lada-vesta-2015', 'lada-vesta-ng', 'lada-granta-fl', 'lada-granta-i', 'lada-niva-travel-2020', 'lada-niva-legend-2021',
      'volkswagen-polo-liftback', 'volkswagen-polo-sedan', 'volkswagen-tiguan-ii', 'volkswagen-passat-b8', 'skoda-octavia-a8', 'skoda-octavia-a7',
      'skoda-rapid-ii', 'skoda-rapid-i', 'skoda-kodiaq-i', 'bmw-3-series-g20', 'bmw-5-series-g30', 'mercedes-benz-e-class-w213', 'haval-jolion-i',
    ];
    for (const id of legacy) expect(findGeneration(id), id).toBeTruthy();
  });

  it('годы выпуска корректны: начало не позже конца, без будущих лет', () => {
    const now = new Date().getFullYear() + 1;
    for (const m of VEHICLE_MODELS)
      for (const g of m.generations) {
        expect(g.from, g.id).toBeGreaterThanOrEqual(1960);
        expect(g.from, g.id).toBeLessThanOrEqual(now);
        if (g.to !== null) expect(g.to, g.id).toBeGreaterThanOrEqual(g.from);
        expect(g.bodies.length, g.id).toBeGreaterThan(0);
      }
  });

  it('нет дублей моделей и одинаковых кузовов внутри поколения', () => {
    for (const mk of VEHICLE_MAKES) {
      const names = mk.models.map((m) => m.model.toLowerCase());
      expect(new Set(names).size, mk.name).toBe(names.length);
      for (const m of mk.models)
        for (const g of m.generations) {
          const keys = g.bodies.map((b) => `${b.body}/${b.variant ?? ''}`);
          expect(new Set(keys).size, g.id).toBe(keys.length);
        }
    }
  });

  it('у каждого изображения есть своё поколение и кузов', () => {
    for (const a of Object.values(manifest as unknown as CarAssetManifest)) {
      const g = findGeneration(a.generationId);
      expect(g, a.assetId).toBeTruthy();
      expect(g!.generation.bodies.some((b) => assetIdFor(g!.generation.id, b.body, b.variant) === a.assetId), a.assetId).toBe(true);
    }
  });

  it('формат кузовов разбирается, лифтбек подписан', () => {
    expect(parseBodies('sedan liftback wagon/cross:SW_Cross')).toEqual([
      { body: 'sedan' },
      { body: 'hatchback', label: 'Лифтбек' },
      { body: 'wagon', variant: 'cross', label: 'SW Cross' },
    ]);
    expect(() => parseBodies('limo')).toThrow();
  });
});

describe('поиск автомобиля', () => {
  it.each([
    ['мазда 6', 'Mazda 6'],
    ['Mazda 6', 'Mazda 6'],
    ['mazda6', 'Mazda 6'],
    ['camry', 'Toyota Camry'],
    ['камри', 'Toyota Camry'],
    ['камри 70', 'Toyota Camry XV70'],
    ['toyota camry xv55', 'Toyota Camry XV55'],
    ['e90', 'BMW 3 Series E90'],
    ['бмв f30', 'BMW 3 Series F30'],
    ['w213', 'Mercedes-Benz E-Class W213'],
    ['солярис', 'Hyundai Solaris'],
    ['хендай крета', 'Hyundai Creta'],
    ['хундай солярис', 'Hyundai Solaris'],
    ['киа рио', 'Kia Rio'],
    ['kia seltos', 'Kia Seltos'],
    ['гелик', 'Mercedes-Benz G-Class'],
    ['крузак 200', 'Toyota Land Cruiser 200'],
    ['lc200', 'Toyota Land Cruiser 200'],
    ['прадо', 'Toyota Land Cruiser Prado'],
    ['приора', 'Lada Priora'],
    ['2114', 'Lada Samara 2113–2115'],
    ['ford focus 2', 'Ford Focus II'],
    ['лансер 10', 'Mitsubishi Lancer X'],
    ['джили монжаро', 'Geely Monjaro'],
    ['monjaro', 'Geely Monjaro'],
    ['хавал джолион', 'Haval Jolion'],
    ['тигго 7 про', 'Chery Tiggo 7 Pro'],
    ['поло седан', 'Volkswagen Polo Седан'],
    ['vfplf 6', 'Mazda 6'],
    ['nbuefy', 'Volkswagen Tiguan'],
    ['шкода октавия a7', 'Skoda Octavia A7'],
  ])('«%s» → %s', (q, expected) => {
    expect(top(q)).toBe(expected);
  });

  it('уточнение кузова: «веста кросс» → Vesta Cross', () => {
    const h = searchVehicles('веста кросс')[0];
    expect(h.model.id).toBe('lada-vesta');
    expect(h.body?.variant).toBe('cross');
  });

  it('по марке — модели марки, популярные первыми', () => {
    const r = searchVehicles('тойота', 50);
    expect(r.every((h) => h.model.make === 'Toyota')).toBe(true);
    expect(r[0].model.pop).toBeGreaterThanOrEqual(r[r.length - 1].model.pop);
    expect(r.length).toBeGreaterThan(10);
  });

  it('несуществующее — пустой результат; марка определяется для статистики', () => {
    expect(searchVehicles('qqqqqq')).toEqual([]);
    expect(detectMake('киа к9')?.name).toBe('Kia');
    expect(detectMake('мой номер а123вс')).toBeUndefined();
  });

  it('раскладка клавиатуры', () => {
    expect(swapLayout('vfplf')).toBe('мазда');
    expect(swapLayout('ьфявф')).toBe('mazda');
  });

  it('популярные модели — самые распространённые', () => {
    const p = popularModels(12).map((m) => m.model);
    expect(p).toEqual(expect.arrayContaining(['Vesta', 'Granta', 'Solaris', 'Rio', 'Camry', 'Polo']));
  });

  it('поиск быстрый на всём каталоге', () => {
    searchVehicles('прогрев индекса');
    const t = performance.now();
    for (const q of ['мазда 6', 'camry 70', 'e90', 'хендай', 'vfplf', 'тигго 7 про макс', 'гранта универсал', 'x5']) searchVehicles(q);
    expect((performance.now() - t) / 8).toBeLessThan(15);
  });
});

describe('миграция сохранённых автомобилей', () => {
  it('профиль с поколением не меняется', () => {
    const car = { make: 'Mazda', model: '6', body: 'sedan' as const, generationId: 'mazda-6-gj', years: '2012–2024 (GJ)', color: 'Красный', colorKey: 'red' };
    expect(migrateCarProfile(car)).toBe(car);
  });

  it('старое название «Vesta SW» → Vesta универсал, поколение не угадывается', () => {
    const r = resolveCar({ make: 'Lada', model: 'Vesta SW', body: 'wagon' });
    expect(r.model?.id).toBe('lada-vesta');
    expect(r.body).toBe('wagon');
    expect(r.generation).toBeUndefined();
    expect(migrateCarProfile({ make: 'Lada', model: 'Vesta SW', body: 'wagon' })?.generationId).toBeUndefined();
  });

  it('поколение из поля «годы» («XV50 (2011–2017)») определяется точно', () => {
    const m = migrateCarProfile({ make: 'Toyota', model: 'Camry', body: 'sedan', years: 'XV50 (2011–2017)', color: 'Белый' });
    expect(m?.generationId).toBe('toyota-camry-xv50');
    expect(m?.color).toBe('Белый');
  });

  it('без года у модели с несколькими поколениями — поколение не выбирается (не показываем чужое)', () => {
    expect(migrateCarProfile({ make: 'Toyota', model: 'Camry', body: 'sedan' })?.generationId).toBeUndefined();
  });

  it('у модели с одним поколением — оно и выбирается', () => {
    expect(migrateCarProfile({ make: 'Kia', model: 'Seltos', body: 'crossover' })?.generationId).toBe('kia-seltos-sp2');
  });

  it('машина, которой нет в каталоге, сохраняется как есть', () => {
    const car = { make: 'Trabant', model: '601', body: 'sedan' as const };
    expect(migrateCarProfile(car)).toEqual(car);
  });
});

describe('статистика неудачного поиска не передаёт личные данные', () => {
  it('передаётся только марка из справочника и диапазон длины', async () => {
    const { failedSearchSummary } = await import('../data/vehicleSearch');
    expect(failedSearchSummary('киа к9')).toEqual({ make: 'kia', length: '4-8' });
  });
  it('без распознанной марки — только длина', async () => {
    const { failedSearchSummary } = await import('../data/vehicleSearch');
    expect(failedSearchSummary('иван петров')).toEqual({ make: 'unknown', length: '9-16' });
  });
  it('госномер, VIN, телефон и длинный текст не уходят', async () => {
    const { failedSearchSummary } = await import('../data/vehicleSearch');
    for (const q of ['лада а123вс77', 'kia XWEPH81ADD0012345', 'киа 89161234567', 'киа моя машина синяя у дома']) {
      expect(Object.keys(failedSearchSummary(q)).sort()).toEqual(['length', 'make']);
    }
  });
});

describe('BMW 3 Series', () => {
  it.each([
    ['BMW G20', 'bmw-3-series-g20'],
    ['BMW 320i', 'bmw-3-series-g20'],
    ['BMW G20 LCI', 'bmw-3-series-g20-lci'],
    ['BMW G21', 'bmw-3-series-g21'],
    ['BMW G28', 'bmw-3-series-g28'],
    ['БМВ 320Li', 'bmw-3-series-g28'],
    ['BMW 320 Li G20', 'bmw-3-series-g28'],
    ['320Li LCI', 'bmw-3-series-g28-lci'],
    ['BMW G20 M Sport дорест', 'bmw-3-series-g20'],
    ['BMW G20 рестайлинг M Sport', 'bmw-3-series-g20-lci'],
    ['BMW 320Li M-пакет', 'bmw-3-series-g28'],
    ['BMW G28 рест м пакет', 'bmw-3-series-g28-lci'],
  ])('%s выбирает соответствующий кузов', (query, generationId) => {
    expect(searchVehicles(query)[0]?.generation?.id).toBe(generationId);
  });

  it('сохраняет профиль седана G20 и переводит сохранённый Touring на G21', () => {
    const sedan = { make: 'BMW', model: '3 Series', body: 'sedan' as const, generationId: 'bmw-3-series-g20' };
    expect(migrateCarProfile(sedan)).toBe(sedan);
    const wagon = migrateCarProfile({ ...sedan, body: 'wagon', color: 'Синий' });
    expect(wagon).toMatchObject({ generationId: 'bmw-3-series-g21', body: 'wagon', color: 'Синий' });
  });
});
