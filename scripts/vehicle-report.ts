/** Отчёт по каталогу автомобилей: марки, модели, поколения, кузова, покрытие изображениями. npx tsx scripts/vehicle-report.ts [запрос…] */
import { readFileSync } from 'node:fs';
import { catalogStats, VEHICLE_MAKES } from '../src/data/vehicleCatalog';
import { searchVehicles } from '../src/data/vehicleSearch';
import { assetIdFor } from '../src/domain/vehicles';

const manifest = JSON.parse(readFileSync('src/data/carAssets.json', 'utf8')) as Record<string, unknown>;
const s = catalogStats();
let withImage = 0;
for (const mk of VEHICLE_MAKES)
  for (const m of mk.models) for (const g of m.generations) for (const b of g.bodies) if (manifest[assetIdFor(g.id, b.body, b.variant)]) withImage++;
console.log(`Марок: ${s.makes}, моделей: ${s.models}, поколений: ${s.generations}, поколение×кузов: ${s.combos}`);
console.log(`С изображением: ${withImage} из ${s.combos} (${((withImage / s.combos) * 100).toFixed(1)}%)`);
for (const q of process.argv.slice(2)) {
  const r = searchVehicles(q, 5);
  console.log(`«${q}» →`, r.map((h) => `${h.model.make} ${h.model.model}${h.generation ? ' ' + h.generation.code : ''} (${h.score.toFixed(0)})`).join(' | ') || '—');
}
