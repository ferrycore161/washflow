/**
 * Аналитика WASHFLOW: Яндекс Метрика (счётчик 113798353) по официальной схеме для SPA —
 * `defer: true` + ручной `hit` при смене экрана, события — `reachGoal`.
 *
 * Правила:
 * - ничего не загружается и не отправляется без согласия пользователя (consent.ts);
 * - счётчик работает только в production-сборке на ferrycore161.github.io —
 *   локальная разработка, preview и e2e в боевой счётчик не пишут, а складывают события
 *   в отладочный буфер window.__wfAnalytics (для тестов);
 * - Вебвизор и карта кликов выключены, пользовательский ввод не передаётся;
 * - блокировщик рекламы не ломает приложение: все вызовы защищены.
 */
import { getConsent } from './consent';

export const METRIKA_ID = 113798353;
export const PRODUCTION_HOST = 'ferrycore161.github.io';
const TAG_URL = 'https://mc.yandex.ru/metrika/tag.js';

/** JavaScript-цели Метрики. Идентификаторы стабильны: по ним настроены цели в интерфейсе Метрики. */
export const GOALS = {
  vehicle_added: 'Добавлен автомобиль (раньше не было)',
  vehicle_changed: 'Сменён автомобиль (другая модель или поколение)',
  vehicle_search: 'Поиск модели автомобиля',
  vehicle_search_failed: 'Поиск автомобиля без результатов',
  vehicle_manual_entry: 'Автомобиль введён вручную (нет в каталоге)',
  chemical_added: 'Добавлена автохимия в «Мою химию»',
  equipment_added: 'Добавлено оборудование',
  wash_started: 'Запущен сценарий мойки',
  wash_completed: 'Мойка завершена',
  wash_abandoned: 'Мойка прервана пользователем',
  shopping_opened: 'Открыт раздел «Покупки»',
  product_recommendation_opened: 'Открыта рекомендация товара',
  external_shop_clicked: 'Переход во внешний магазин',
  demo_profile_loaded: 'Загружен демо-профиль',
  pwa_installed: 'Приложение установлено на экран «Домой»',
} as const;
export type GoalName = keyof typeof GOALS;
export type GoalParams = Record<string, string | number | boolean | undefined>;

type Ym = ((id: number, method: string, ...args: unknown[]) => void) & { a?: unknown[][]; l?: number };
export interface DebugEvent {
  type: 'hit' | 'goal' | 'init';
  name?: string;
  url?: string;
  params?: GoalParams;
  at: number;
}
declare global {
  interface Window {
    ym?: Ym;
    __wfAnalytics?: DebugEvent[];
    [key: `disableYaCounter${number}`]: boolean | undefined;
  }
}

let initialized = false;
let lastUrl: string | null = null;
let tagStub: Ym | undefined;
const sentOnce = new Set<string>();

export const isProductionHost = () =>
  import.meta.env.PROD && typeof location !== 'undefined' && location.hostname === PRODUCTION_HOST && location.pathname.startsWith('/washflow/');
const enabled = () => getConsent() === 'granted';

function debugPush(e: Omit<DebugEvent, 'at'>) {
  try {
    const buffer = (window.__wfAnalytics ??= []);
    if (buffer.length >= 100) buffer.shift();
    buffer.push({ ...e, at: Date.now() });
  } catch {
    /* ignore */
  }
}

function ym(method: string, ...args: unknown[]) {
  try {
    window.ym?.(METRIKA_ID, method, ...args);
  } catch {
    /* Метрика заблокирована или сломана — приложение работает дальше */
  }
}

function displayMode(): 'standalone' | 'browser' {
  try {
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
    return standalone ? 'standalone' : 'browser';
  } catch {
    return 'browser';
  }
}

/** Загрузка тега Метрики (официальный сниппет): один раз, async, без повторной инициализации. */
function loadTag() {
  const w = window;
  if (!w.ym) {
    const stub = function (...args: unknown[]) {
      (stub.a = stub.a || []).push(args);
    } as Ym;
    stub.l = Date.now();
    w.ym = tagStub = stub;
  }
  if ([...document.scripts].some((s) => s.src === TAG_URL)) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = TAG_URL;
  s.onerror = () => {
    /* заблокировано — тихо продолжаем без статистики */
  };
  document.head.appendChild(s);
}

/** Запускает аналитику, если есть согласие. Безопасно вызывать много раз. */
export function initAnalytics(): boolean {
  if (initialized || !enabled() || typeof window === 'undefined') return initialized;
  initialized = true;
  window[`disableYaCounter${METRIKA_ID}`] = false;
  const params = { app_version: __APP_VERSION__, display_mode: displayMode() };
  if (isProductionHost()) {
    loadTag();
    ym('init', {
      defer: true, // просмотры отправляем сами при смене экрана — без двойного учёта
      clickmap: false,
      trackLinks: false,
      accurateTrackBounce: false,
      webvisor: false,
      trackHash: false,
      sendTitle: false,
      params,
    });
  } else debugPush({ type: 'init', params });
  return true;
}

/** Останавливает отправку (пользователь отозвал согласие) и удаляет cookies Метрики. */
export function stopAnalytics() {
  if (!initialized) return;
  initialized = false;
  lastUrl = null;
  try {
    if (isProductionHost()) {
      if (tagStub && window.ym === tagStub) tagStub.a = [];
      else ym('destruct');
    }
    window[`disableYaCounter${METRIKA_ID}`] = true;
    for (const c of document.cookie.split(';')) {
      const name = c.split('=')[0].trim();
      if (name.startsWith('_ym')) {
        for (const path of ['/', '/washflow/']) {
          document.cookie = `${name}=; Max-Age=0; path=${path}`;
          document.cookie = `${name}=; Max-Age=0; path=${path}; domain=${location.hostname}`;
        }
      }
    }
    for (const k of Object.keys(localStorage)) if (k.startsWith('_ym')) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** Виртуальный просмотр экрана SPA. Повтор того же адреса (перерисовка) не отправляется. */
export function trackPage(url: string, title?: string) {
  if (!enabled() || !initialized || url === lastUrl) return;
  const referer = lastUrl ?? '';
  lastUrl = url;
  if (isProductionHost()) ym('hit', url, { title: title ?? document.title, referer });
  else debugPush({ type: 'hit', url, params: { title, referer } });
}

/**
 * Событие (цель). `once` — ключ, по которому событие отправляется один раз за сессию
 * (например, id мойки): повторные рендеры и двойные нажатия дублей не дают.
 */
export function track(name: GoalName, params?: GoalParams, opts?: { once?: string }) {
  if (!enabled() || !initialized) return;
  if (opts?.once) {
    const key = `${name}:${opts.once}`;
    if (sentOnce.has(key)) return;
    sentOnce.add(key);
  }
  const clean = params && Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
  if (isProductionHost()) ym('reachGoal', name, clean && Object.keys(clean).length ? clean : undefined);
  else debugPush({ type: 'goal', name, params: clean });
}

/** Для тестов. */
export function __resetAnalyticsForTests() {
  initialized = false;
  lastUrl = null;
  sentOnce.clear();
  if (typeof window !== 'undefined') window.__wfAnalytics = [];
}

/** Длительность корзинами — точные значения не нужны. */
export function durationBucket(sec: number): string {
  const m = sec / 60;
  return m < 10 ? '<10' : m < 20 ? '10-20' : m < 30 ? '20-30' : m < 45 ? '30-45' : m < 60 ? '45-60' : '60+';
}

/** Домен ссылки магазина → тип магазина (без полного URL). */
export function shopKind(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('wildberries')) return 'wildberries';
    if (h.includes('ozon')) return 'ozon';
    if (h.includes('market.yandex') || h.includes('ya.ru')) return 'yandex_market';
    if (h.includes('time2detailing')) return 'time2detailing';
    if (h.includes('megamarket')) return 'megamarket';
    return 'official';
  } catch {
    return 'other';
  }
}
