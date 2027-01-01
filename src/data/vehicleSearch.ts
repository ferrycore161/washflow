import type { VehicleBody, VehicleGeneration, VehicleMake, VehicleModel } from '../domain/vehicles';
import { VEHICLE_MAKES } from './vehicleCatalog';

/**
 * Поиск по каталогу автомобилей: марка, модель, индекс поколения/кузова,
 * кириллицей и латиницей, транслитом и в неверной раскладке клавиатуры
 * («vfplf 6» → «мазда 6»). Индекс строится один раз при первом запросе (~1–2 мс).
 */

export interface VehicleHit {
  model: VehicleModel;
  /** Поколение, если запрос указал на него (код, «камри 70»). */
  generation?: VehicleGeneration;
  /** Кузов, если запрос его назвал («веста кросс», «октавия комби»). */
  body?: VehicleBody;
  score: number;
}

/** Названия кузовов и вариантов, которыми уточняют запрос. */
const BODY_WORDS: Record<string, string[]> = {
  sedan: ['седан', 'sedan'],
  hatchback: ['хэтчбек', 'хетчбек', 'хечбек', 'hatchback', 'лифтбек', 'liftback'],
  wagon: ['универсал', 'wagon', 'sw', 'combi', 'комби', 'touring', 'avant', 'mcv', 'variant'],
  crossover: ['кроссовер', 'crossover'],
  suv: ['внедорожник', 'suv'],
  minivan: ['минивэн', 'минивен', 'компактвэн', 'minivan'],
  pickup: ['пикап', 'pickup'],
  coupe: ['купе', 'coupe'],
  van: ['фургон', 'van'],
  cross: ['кросс', 'cross'],
  stepway: ['степвей', 'stepway'],
  '3d': ['3 двери', '3дв', 'трехдверка', '3d'],
  '5d': ['5 дверей', '5дв', '5d'],
};
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y',
  ь: '', э: 'e', ю: 'yu', я: 'ya',
};
const EN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU_KEYS = 'йцукенгшщзхъфывапролджэячсмитьбюё';

export function normalizeQuery(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[‐-―]/g, '-')
    .replace(/[«»"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const squash = (s: string) => s.replace(/[\s\-_.'’/+]/g, '');
const translit = (s: string) => s.replace(/[а-я]/g, (c) => CYR[c] ?? c);
/** Текст, набранный не в той раскладке: «vfplf» → «мазда», «ьфявф» → «mazda». */
export function swapLayout(s: string): string {
  return [...s]
    .map((c) => {
      const i = EN_KEYS.indexOf(c);
      if (i >= 0) return RU_KEYS[i];
      const j = RU_KEYS.indexOf(c);
      return j >= 0 ? EN_KEYS[j] : c;
    })
    .join('');
}
/** Все формы слова для индекса: как есть и транслитом, без пробелов и дефисов. */
const forms = (s: string) => {
  const n = normalizeQuery(s);
  return [squash(n), squash(translit(n))];
};

interface ModelEntry {
  model: VehicleModel;
  make: VehicleMake;
  /** Слова марки. */
  makeWords: string[];
  /** Слова модели (без марки) и сочетания «марка+модель». */
  modelWords: string[];
  gens: { gen: VehicleGeneration; words: string[] }[];
  bodies: { body: VehicleBody; words: string[] }[];
}

let INDEX: ModelEntry[] | null = null;

function genWords(g: VehicleGeneration): string[] {
  const w = new Set<string>();
  const add = (s: string) => forms(s).forEach((f) => f && w.add(f));
  add(g.code);
  for (const a of g.alias ?? []) add(a);
  // «XV70» ищется и как «70», «E90» — как «90»: только вместе с моделью (см. matchGen)
  const digits = g.code.replace(/\D/g, '');
  if (digits.length >= 2 && digits !== g.code) w.add(digits);
  // «Focus II» — «фокус 2», «Golf Mk7» — «гольф 7»
  const roman = ROMAN[g.code.toLowerCase()];
  if (roman) w.add(roman);
  const mk = g.code.match(/^mk(\d+)$/i);
  if (mk) w.add(mk[1]);
  return [...w];
}

function index(): ModelEntry[] {
  if (INDEX) return INDEX;
  INDEX = [];
  for (const make of VEHICLE_MAKES) {
    const makeWords = [...new Set([make.name, ...make.alias].flatMap(forms))].filter(Boolean);
    for (const model of make.models) {
      const names = [model.model, ...(model.alias ?? [])];
      const modelWords = new Set<string>();
      for (const n of names) {
        forms(n).forEach((f) => f && modelWords.add(f));
        for (const mw of makeWords) forms(n).forEach((f) => modelWords.add(mw + f));
      }
      const bodies = new Map<string, { body: VehicleBody; words: string[] }>();
      for (const g of model.generations)
        for (const b of g.bodies) {
          const key = b.body + (b.variant ?? '');
          if (bodies.has(key)) continue;
          const names = [...(BODY_WORDS[b.body] ?? []), ...(b.variant ? BODY_WORDS[b.variant] ?? [b.variant] : []), ...(b.label ? [b.label] : [])];
          bodies.set(key, { body: b, words: [...new Set(names.flatMap(forms))].filter(Boolean) });
        }
      INDEX.push({
        model,
        make,
        makeWords,
        modelWords: [...modelWords],
        gens: model.generations.map((gen) => ({ gen, words: genWords(gen) })),
        bodies: [...bodies.values()],
      });
    }
  }
  return INDEX;
}

/** Насколько слово запроса совпадает со словом индекса: 3 — точно, 2 — начало, 1 — внутри. */
function wordScore(q: string, words: string[]): number {
  let best = 0;
  for (const w of words) {
    if (w === q) return 3;
    if (best < 2 && w.startsWith(q)) best = 2;
    else if (best === 0 && q.length >= 3 && w.includes(q)) best = 1;
  }
  return best;
}

function matchGen(e: ModelEntry, token: string, modelScore = wordScore(token, e.modelWords)): VehicleGeneration | undefined {
  // слово, которое и так часть названия модели, поколение не выбирает («рио» ≠ «рио 4»)
  if (modelScore >= 2) return undefined;
  for (const { gen, words } of e.gens) if (words.includes(token)) return gen;
  if (token.length >= 3) for (const { gen, words } of e.gens) if (words.some((w) => w.length > 2 && w.startsWith(token))) return gen;
  return undefined;
}

function matchBody(e: ModelEntry, token: string, gen?: VehicleGeneration): VehicleBody | undefined {
  if (token.length < 2) return undefined;
  // вариант («кросс») важнее общего типа: «веста кросс» — именно Cross
  let first: VehicleBody | undefined;
  for (const { body, words } of e.bodies) {
    if (!words.some((w) => w === token || (token.length >= 4 && w.startsWith(token)))) continue;
    if (gen && !gen.bodies.some((b) => b.body === body.body && b.variant === body.variant)) continue;
    if (body.variant) return body;
    first ??= body;
  }
  return first;
}

function scoreEntry(
  e: ModelEntry,
  tokens: string[],
  whole: string,
): { score: number; generation?: VehicleGeneration; body?: VehicleBody } | null {
  // весь запрос целиком: «mazda6», «киарио», «lc200»
  let score = 0;
  let generation: VehicleGeneration | undefined;
  let body: VehicleBody | undefined;
  const wm = wordScore(whole, e.modelWords);
  if (wm === 3) score = 100;
  else if (wm === 2) score = 70;
  // по словам: каждое слово — марка, модель, поколение или кузов
  if (!score) {
    let sum = 0;
    let modelHit = false;
    let makeHit = false;
    for (const t of tokens) {
      const sModel = wordScore(t, e.modelWords);
      if (sModel >= 2 || (sModel === 1 && t.length >= 4)) {
        sum += sModel * 12;
        modelHit = true;
        continue;
      }
      const sMake = wordScore(t, e.makeWords);
      if (sMake >= 2) {
        sum += sMake * 6;
        makeHit = true;
        continue;
      }
      const gen = matchGen(e, t, sModel);
      if (gen) {
        generation = gen;
        sum += 22;
      } else if (matchBody(e, t)) {
        sum += 4;
      } else if (sModel === 1) {
        sum += 6;
        modelHit = true;
      } else return null;
    }
    // только индекс поколения без модели («e90», «2114») — годится, если это не короткое число
    const genOnly = generation && (/[a-zа-я]/.test(tokens.join('')) || tokens.join('').length >= 4);
    if (!modelHit && !makeHit && !genOnly) return null;
    // только марка: все её модели, по популярности
    score = modelHit ? 40 + sum : generation ? 45 + sum : 20 + sum;
  } else {
    // «камри 70» слитно не совпадёт с моделью — поколение и кузов ищем по отдельным словам
    for (const t of tokens) generation ??= matchGen(e, t);
  }
  for (const t of tokens) body ??= matchBody(e, t, generation);
  if (generation) score += 15;
  return { score: score + e.model.pop * 1.5, generation, body };
}

export function searchVehicles(query: string, limit = 30): VehicleHit[] {
  let q = normalizeQuery(query)
    .replace(/\b(3(?:20|25|30))[ -]+(li|i)\b/g, '$1$2')
    .replace(/(?<=[a-zа-я0-9])\s+lci\b/g, '-lci');
  if (/(?:^|\s)(?:bmw|бмв|[gг]2[08]|3(?:20|25|30)(?:li|i))(?=\s|-|$)/.test(q)) {
    q = q
      .replace(/(?:^|\s)[mм][\s-]*(?:sport|спорт|пакет(?:е|ом)?)(?=\s|$)/g, '')
      .replace(/(?:^|\s)дорест(?:айлинг)?(?=\s|$)/g, '')
      .replace(/([gг]2[08]|3(?:20|25|30)(?:li|i))\s+рест(?:айлинг)?(?=\s|$)/g, '$1-lci')
      .trim();
  }
  // «G20» в запросах 320Li часто обозначает семейство 3 Series. Индекс седана Li — G28.
  if (/\b3(?:20|25|30)li\b/.test(q)) q = q.replace(/(?:^|\s)[gг]20(?=\s|$)/g, '').trim();
  if (!q) return [];
  const best = new Map<string, VehicleHit>();
  for (const v of new Set([q, swapLayout(q)])) {
    const transliterated = translit(v);
    // В латинице и транслитерации могут получиться одинаковые запросы.
    const candidates = [...new Set([v, transliterated])].map((form) => ({
      tokens: form.split(' ').filter(Boolean).map(squash),
      whole: squash(form),
    }));
    for (const e of index()) {
      for (const { tokens, whole } of candidates) {
        const r = scoreEntry(e, tokens, whole);
        if (!r) continue;
        const prev = best.get(e.model.id);
        const score = r.score - (v === q ? 0 : 5);
        if (!prev || score > prev.score) best.set(e.model.id, { model: e.model, generation: r.generation, body: r.body, score });
      }
    }
  }
  const hits = [...best.values()].sort(
    (a, b) => b.score - a.score || a.model.make.localeCompare(b.model.make) || a.model.model.localeCompare(b.model.model),
  );
  // случайные совпадения внутри слова («нива» в «карнивал») не показываем рядом с точными
  const top = hits[0]?.score ?? 0;
  return hits.filter((h) => h.score >= top * 0.55).slice(0, limit);
}

/** Марка, если запрос её называет (для агрегированной статистики неудачных поисков). */
export function detectMake(query: string): VehicleMake | undefined {
  const q = normalizeQuery(query);
  if (!q) return undefined;
  for (const v of [q, swapLayout(q)]) {
    for (const t of v.split(' ')) {
      const fs = [squash(t), squash(translit(t))];
      const make = VEHICLE_MAKES.find((m) => index().some((e) => e.make === m && fs.some((f) => f.length >= 2 && e.makeWords.includes(f))));
      if (make) return make;
    }
  }
  return undefined;
}

/** Самые распространённые модели — для пустого запроса. */
export function popularModels(limit = 12): VehicleModel[] {
  return VEHICLE_MAKES.flatMap((m) => m.models)
    .filter((m) => m.pop > 0)
    .sort((a, b) => b.pop - a.pop || a.make.localeCompare(b.make))
    .slice(0, limit);
}

/** Не передаём ни запрос, ни фрагменты введённого текста. */
export function failedSearchSummary(query: string): { make: string; length: string } {
  const size = normalizeQuery(query).length;
  const length = size < 4 ? '1-3' : size < 9 ? '4-8' : size < 17 ? '9-16' : '17+';
  return { make: detectMake(query)?.id ?? 'unknown', length };
}
