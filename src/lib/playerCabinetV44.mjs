// Presentation-only projection: does not calculate or persist game statistics.
const axisKeys = Object.freeze({
  'Здоровье':'hp', 'Физ. сила':'strength', 'Скорость':'speed', 'Мана':'mp',
  'Атака':'attack', 'Дебаф':'debuff', 'Призыв':'summon', 'Баф':'buff',
  'Зелья':'potions', 'Лечение':'healing', 'Защита':'defense',
});
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
export function projectCabinetSkills(skills, level, progressPercent) {
  const fraction = Number.isFinite(progressPercent) ? clamp(progressPercent / 100, 0, 1) : 0;
  return skills.map(skill => {
    if (!Number.isFinite(level) || !Number.isFinite(skill.unlockLevel)) return {...skill};
    const unlocked = level >= skill.unlockLevel;
    const progress = unlocked ? 100 : Number(clamp(100 - (skill.unlockLevel - level) + fraction, 0, 100).toFixed(2));
    return {...skill, unlocked, progress};
  }).sort((a,b) => a.unlockLevel-b.unlockLevel);
}
export function projectCabinetRadar(points, stats, maxHp, maxMp) {
  return points.map(point => {
    const key = axisKeys[point.label];
    const value = key === 'hp' ? maxHp : key === 'mp' ? maxMp : key && stats ? stats[key] : undefined;
    if (!Number.isFinite(value)) return {...point};
    const actual = Math.max(0, value);
    const percent = Number.isFinite(point.top) && point.top > 0 ? Number((actual / point.top * 100).toFixed(2)) : 0;
    return {...point, actual, percent};
  });
}

// View only: keep the full projection for numeric cards and omit zero axes only from the chart.
export function visibleCabinetRadar(points) {
  return points.filter(point => Number.isFinite(point.actual) && point.actual > 0 && Number.isFinite(point.percent) && Number.isFinite(point.top) && point.top > 0);
}
function classToken(value) {
  return String(value ?? '').toLowerCase().replace(/ё/g,'е').replace(/хиллер/g,'хилер').replace(/бафер/g,'баффер').replace(/саппорт/g,'сапорт').replace(/([х×])(?=\s*3)/g,'x').replace(/[^a-zа-я0-9]/g,'');
}
export function resolveCabinetClass(value, catalog) {
  const key = classToken(value);
  if (!key) return undefined;
  const alias = {хилерхолер:'healer',домагер:'dps',дд:'dps'}[key];
  return catalog.find(item => classToken(item.id) === key || classToken(item.name) === key || item.id === alias);
}
