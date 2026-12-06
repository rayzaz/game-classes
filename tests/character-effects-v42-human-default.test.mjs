import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { validateEffectsV4 } from '../netlify/functions/_shared/_character-effects-v4.mjs';

const tsSource = readFileSync(new URL('../src/lib/characterEffectsV4.ts', import.meta.url), 'utf8');
const transpiled = ts.transpileModule(tsSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const tsModule = { exports: {} };
runInNewContext(transpiled, { module: tsModule, exports: tsModule.exports, Date, Math, Number, String, Object, Array, Set, JSON });
const lib = tsModule.exports;

const appsScript = readFileSync(new URL('../scripts/GOS_MAG_CHARACTER_EFFECTS_V4.gs', import.meta.url), 'utf8');
const appsContext = {
  console, normalizeCharacterId: (value) => String(value).trim().toLowerCase(),
  readSpecialSkills: () => [], Number, Math, JSON, Date, String, Object, Array, isFinite,
};
runInNewContext(appsScript + `\nthis.api = {
  empty: gosmagV4Empty_, read: gosmagV4Read_, validate: gosmagV4Validate_,
  calculate: gosmagV4Calculate_, record: gosmagV41GlobalRecord_, statRows: GOSMAG_V4_STAT_ROWS_
};`, appsContext);
const gas = appsContext.api;

function emptyCharacterSheet(profileText = '') {
  return { getRange: () => ({ getDisplayValue: () => profileText }) };
}
function emptySpreadsheet() {
  return { getSheetByName: () => null };
}
function savedSpreadsheet(profile) {
  const sheet = {
    getRange(a1) {
      if (a1 === 'A1') return { getValue: () => 'GOSMAG_CHARACTER_EFFECTS_V4' };
      if (a1 === 'K2') return { getValue: () => JSON.stringify(profile) };
      throw new Error(`Unexpected range ${a1}`);
    },
  };
  return { getSheetByName: (name) => name === 'ЭФФЕКТЫ_V4' ? sheet : null };
}

const demonSource = {
  id: 'race:demon', kind: 'race', origin: 'race', name: 'Демон', description: '',
  enabled: true, archived: false,
  effects: [{ id: 'effect:hp', kind: 'modifier', stat: 'hp', mode: 'percent', value: 20, trigger: 'always' }],
};

test('new V4 profile defaults to Human without creating a race source', () => {
  assert.match(tsSource, /return \{ schemaVersion: 4, revision: 0, race: DEFAULT_RACE_V4, sources: \[\] \}/);
  const fromGoogle = gas.read(emptySpreadsheet(), emptyCharacterSheet('Возраст: 25 лет\nИстория: ...'));
  assert.equal(fromGoogle.race, 'Человек');
  assert.equal(fromGoogle.sources.some((source) => source.kind === 'race'), false);
});

test('legacy profile race line is preserved for a non-human character', () => {
  const profile = gas.read(emptySpreadsheet(), emptyCharacterSheet('Раса: Демон\nВозраст: 25 лет'));
  assert.equal(profile.race, 'Демон');
  assert.equal(profile.sources.filter((source) => source.kind === 'race' && !source.archived).length, 1);
  assert.equal(profile.sources.find((source) => source.kind === 'race').name, 'Демон');
});

test('switching a saved race to Human removes old race modifiers from the read model', () => {
  const profile = gas.read(savedSpreadsheet({
    schemaVersion: 4, revision: 3, race: 'Человек',
    sources: [{ ...demonSource, name: 'Человек' }],
  }), emptyCharacterSheet(''));
  assert.equal(profile.race, 'Человек');
  assert.equal(profile.sources.some((source) => source.kind === 'race'), false);
  const calculated = gas.calculate({ hp: 100 }, profile.sources);
  assert.equal(calculated.stats.hp, 100);
});

test('Google validation accepts implicit Human and rejects explicit Human modifiers', () => {
  const human = gas.validate({ schemaVersion: 4, revision: 0, race: '', sources: [] });
  assert.equal(human.race, 'Человек');
  assert.equal(human.sources.length, 0);
  assert.throws(() => gas.validate({
    race: 'Человек', sources: [{ id: 'race:human', kind: 'race', origin: 'race', name: 'Человек', enabled: true, effects: [] }],
  }), /Человек.*по умолчанию/);
});

test('Google validation preserves older non-human profiles and checks an explicit race source', () => {
  assert.equal(gas.validate({ race: 'Демон', sources: [] }).race, 'Демон');
  const demon = gas.validate({ race: 'Демон', sources: [demonSource] });
  assert.equal(demon.race, 'Демон');
  assert.equal(demon.sources.length, 1);
});

test('frontend race transition removes old modifiers and keeps Human implicit', () => {
  const human = lib.emptyEffectsV4();
  assert.equal(human.race, 'Человек');
  assert.equal(human.sources.length, 0);
  const demon = lib.applyRaceV4(human, 'Демон');
  demon.sources[0].effects.push({ id: 'hp-bonus', kind: 'modifier', stat: 'hp', mode: 'percent', value: 20, trigger: 'always' });
  assert.equal(lib.calculateEffectsV4({ hp: 100 }, demon.sources).stats.hp, 120);
  const witch = lib.applyRaceV4(demon, 'Ведьма');
  assert.equal(witch.race, 'Ведьма');
  assert.equal(witch.sources.filter((source) => source.kind === 'race').length, 1);
  assert.equal(witch.sources.find((source) => source.kind === 'race').effects.length, 0);
  assert.equal(lib.calculateEffectsV4({ hp: 100 }, witch.sources).stats.hp, 100);
  const returnedHuman = lib.applyRaceV4(witch, 'Человек');
  assert.equal(returnedHuman.race, 'Человек');
  assert.equal(returnedHuman.sources.some((source) => source.kind === 'race'), false);
  assert.equal(lib.calculateEffectsV4({ hp: 100 }, returnedHuman.sources).stats.hp, 100);
});

test('keeping the same race preserves its configured modifiers', () => {
  const demon = lib.applyRaceV4(lib.emptyEffectsV4(), 'Демон');
  demon.sources[0].effects.push({ id: 'mp-bonus', kind: 'modifier', stat: 'mp', mode: 'flat', value: 50, trigger: 'always' });
  const unchanged = lib.applyRaceV4(demon, 'Демон');
  assert.equal(unchanged.sources[0].effects.length, 1);
  assert.equal(lib.calculateEffectsV4({ mp: 100 }, unchanged.sources).stats.mp, 150);
});

test('Netlify validation normalizes blank race to Human and enforces race-source consistency', () => {
  const human = validateEffectsV4({ race: '', sources: [] });
  assert.equal(human.race, 'Человек');
  assert.equal(human.sources.length, 0);
  assert.throws(() => validateEffectsV4({ race: 'Человек', sources: [demonSource] }), /Человек.*по умолчанию/);
  assert.equal(validateEffectsV4({ race: 'Демон', sources: [] }).race, 'Демон');
  assert.equal(validateEffectsV4({ race: 'Демон', sources: [demonSource] }).race, 'Демон');
});

test('global summary shows Human when the profile has no explicit race', () => {
  const stats = Object.fromEntries(gas.statRows.map(([key]) => [key, 0]));
  const record = gas.record({ characterId: 'human-test', name: 'Тест', spreadsheetId: 'sheet-id' },
    { revision: 0, race: '', sources: [] }, { stats });
  assert.equal(record[2], 'Человек');
});

test('admin UI requires applying a race change and player card falls back to Human', () => {
  const admin = readFileSync(new URL('../src/components/admin/AdminCharacterEffectsV4.tsx', import.meta.url), 'utf8');
  const player = readFileSync(new URL('../src/components/PlayerCabinet.tsx', import.meta.url), 'utf8');
  assert.match(admin, /applyRaceV4/);
  assert.match(admin, /Применить расу/);
  assert.match(admin, /старые расовые эффекты сбрасываются/);
  assert.match(player, /data\.effectsV4\.race \|\| 'Человек'/);
});
