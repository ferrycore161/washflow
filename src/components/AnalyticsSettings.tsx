import { Link } from 'react-router-dom';
import { BackHeader } from './ui';
import { setConsent, useConsent } from '../lib/consent';

function AnalyticsChoices() {
  const consent = useConsent();
  return (
    <div className="analytics-choices">
      <button className="btn btn-secondary" aria-pressed={consent === 'denied'} onClick={() => setConsent('denied')}>Отключить</button>
      <button className="btn btn-secondary" aria-pressed={consent === 'granted'} onClick={() => setConsent('granted')}>Разрешить</button>
    </div>
  );
}

export function AnalyticsNotice() {
  return (
    <aside className="analytics-notice card" aria-label="Согласие на статистику">
      <b>Статистика использования</b>
      <p className="muted">Разрешить Яндекс Метрике считать посещения и действия в приложении? <Link to="/privacy">Подробнее</Link></p>
      <AnalyticsChoices />
    </aside>
  );
}

export function AnalyticsSettings() {
  const consent = useConsent();
  return (
    <section className="section card">
      <h2 className="h3">Конфиденциальность</h2>
      <p className="muted">Яндекс Метрика {consent === 'granted' ? 'включена' : 'выключена'}.</p>
      <AnalyticsChoices />
      <Link className="src-link analytics-policy-link" to="/privacy">Политика конфиденциальности</Link>
    </section>
  );
}

export function Privacy() {
  return (
    <div className="screen no-tabbar">
      <BackHeader title="Конфиденциальность" />
      <section className="section card">
        <h1 className="h2">Политика конфиденциальности</h1>
        <p>Профиль автомобиля, оборудование, автохимия и история моек хранятся на устройстве. Резервную копию вы сохраняете самостоятельно.</p>
        <p>По вашему согласию WASHFLOW загружает Яндекс Метрику. Она использует cookies и технические данные браузера и устройства для подсчёта посещений. Приложение передаёт типы открытых экранов и действий, например запуск мойки или добавление оборудования. Для поиска автомобиля передаётся категория результата, а при отсутствии результатов — марка из справочника и диапазон длины запроса.</p>
        <p>Текст запросов, поля профиля и содержимое форм не передаются. Вебвизор выключен. Вы можете отозвать согласие в разделе «Профиль → Конфиденциальность».</p>
        <p><a className="src-link" href="https://yandex.ru/legal/confidential/" rel="noreferrer" target="_blank">Политика конфиденциальности Яндекса</a></p>
      </section>
      <AnalyticsSettings />
    </div>
  );
}
