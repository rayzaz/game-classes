import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source = readFileSync(new URL('../scripts/GOS_MAG_CHARACTER_EFFECTS_V4.gs',import.meta.url),'utf8');
const page = readFileSync(new URL('../src/components/PlayerCabinet.tsx',import.meta.url),'utf8');
const admin = readFileSync(new URL('../src/components/admin/AdminCharacterEffectsV4.tsx',import.meta.url),'utf8');
const context = {console,normalizeCharacterId:(v)=>String(v).toLowerCase(),Number,Math,JSON,Date,String,Object,Array,Error,isFinite};
runInNewContext(source+'\nthis.api={record:gosmagV41GlobalRecord_,sources:gosmagV41SourceLines_,upsert:gosmagV41UpsertGlobal_,sync:gosmagV41SyncGlobal_};',context);
const {api} = context;
const entry = {characterId:'demon-test',name:'Герой',spreadsheetId:'dummy-id'};
const sourceRace = {id:'r1',kind:'race',name:'Демон',origin:'race',enabled:true,archived:false,effects:[{kind:'modifier',stat:'mp',mode:'percent',value:20,trigger:'always'}]};
const book = {id:'f1',kind:'feature',name:'Дар книги',origin:'book',enabled:true,archived:false,effects:[{kind:'ability',abilityName:'Огненное зрение',trigger:'always'},{kind:'modifier',stat:'defense',mode:'flat',value:-10,trigger:'battle'}]};
const profile = {revision:2,race:'Демон',sources:[sourceRace,book]};
const effective = {stats:Object.fromEntries(['hp','mp','strength','speed','attack','defense','healing','buff','debuff','potions','summon','movement','speedModifier','physical','other'].map((name,i)=>[name,100+i]))};
class FakeSheet {
  constructor(){this.cells=new Map();this.rows=300;this.formulas=new Map();this.frozen=0;}
  key(r,c){return `${r},${c}`;}
  getRange(r,c,n=1,m=1){
    if(typeof r==='string'){
      const match=/^([A-Z]+)(\d+)$/.exec(r);if(!match) throw Error('unknown range '+r);
      c=0;for(const code of match[1])c=c*26+code.charCodeAt(0)-64;
      r=Number(match[2]);
    }
    const self=this;
    const matrix=(map)=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>map.get(self.key(r+i,c+j)) ?? ''));
    return {getValues:()=>matrix(self.cells),getDisplayValues:()=>matrix(self.cells).map((line)=>line.map(String)),getFormulas:()=>matrix(self.formulas),
      getValue:()=>self.cells.get(self.key(r,c)) ?? '',
      setValue(v){self.cells.set(self.key(r,c),v);return this;},
      setValues(values){for(let i=0;i<n;i++)for(let j=0;j<m;j++)self.cells.set(self.key(r+i,c+j),values[i][j]);return this;}};
  }
  getLastRow(){let max=0;for(const key of this.cells.keys()){const r=Number(key.split(',')[0]);if(r>max)max=r;}return max;}
  getMaxRows(){return this.rows;}
  insertRowsAfter(_row,n){this.rows+=n;}
  setFrozenRows(n){this.frozen=n;}
}
class FakeSpreadsheet {
  constructor(){this.sheets=new Map();}
  getSheetByName(name){return this.sheets.get(name)||null;}
  insertSheet(name){if(this.sheets.has(name))throw Error('duplicate');const sheet=new FakeSheet();this.sheets.set(name,sheet);return sheet;}
}
test('global record contains race, book, conditional effects and 15 real stats',()=>{
  const arr=api.record(entry,profile,effective);
  assert.equal(arr.length,25);
  assert.equal(arr[2],'Демон');
  assert.match(arr[3],/Дар книги/);
  assert.match(arr[4],/Огненное зрение/);
  assert.match(arr[5],/mp \+20%/);
  assert.match(arr[6],/defense -10 \[battle\]/);
  assert.equal(arr[11],101);
});
test('upsert writes only to new owned tab and updates same row with stable ID',()=>{
  const ss=new FakeSpreadsheet();
  assert.equal(api.upsert(ss,entry,profile,effective).row,3);
  const sheet=ss.getSheetByName('ЭФФЕКТЫ_V4_СВОД');
  assert.equal(sheet.getRange('A1').getValue(),'GOSMAG_EFFECTS_V41_GLOBAL');
  assert.equal(sheet.getRange('A3').getValue(),'demon-test');
  assert.equal(sheet.getRange('C3').getValue(),'Демон');
  assert.equal(sheet.getRange('L3').getValue(),101);
  const newer={...profile,race:'Ведьма',revision:3};
  assert.equal(api.upsert(ss,entry,newer,effective).row,3);
  assert.equal(sheet.getRange('C3').getValue(),'Ведьма');
  assert.equal(sheet.getLastRow(),3);
  assert.equal(sheet.frozen,2);
});
test('foreign tab marker prevents any overwriting',()=>{
  const ss=new FakeSpreadsheet();const sheet=ss.insertSheet('ЭФФЕКТЫ_V4_СВОД');
  sheet.getRange('A1').setValue(' чужой лист');
  assert.throws(()=>api.upsert(ss,entry,profile,effective),/принадлежит другой системе/);
  assert.equal(sheet.getLastRow(),1);
});
test('central writes fail closed on duplicate ID, formulas and incompatible header',()=>{
  const ss=new FakeSpreadsheet();api.upsert(ss,entry,profile,effective);
  const sheet=ss.getSheetByName('ЭФФЕКТЫ_V4_СВОД');
  sheet.formulas.set('3,13','=TODAY()');
  assert.throws(()=>api.upsert(ss,entry,profile,effective),/формулу/);
  sheet.formulas.clear();sheet.getRange('B2').setValue('сломанный заголовок');
  assert.throws(()=>api.upsert(ss,entry,profile,effective),/заголовок/);
});
test('saving personal data is distinct from global mirror status; both books targeted',()=>{
  assert.match(source,/var globalSync = gosmagV41SyncGlobal_\(entry,profile,effective,main\)/);
  assert.match(source,/if \(String\(sheet.getRange\('K2'\).getValue\(\)\) !== data\) throw/);
  assert.match(source,/MAIN_SPREADSHEET_ID,preopenedMain/);
  assert.match(source,/SYSTEM_SPREADSHEET_ID,preopenedSystem/);
  assert.match(source,/function GOSMAG_V41_SYNC_GLOBAL_BATCH\(/);
  assert.match(admin,/globalSync\?\.ok/);
  assert.match(page,/nero-v41-breakdown/);
  assert.match(page,/EFFECT_STATS_V4\.map/);
  assert.match(page,/previous\.effectsV4, previous\.effectiveStatsV4/);
  assert.match(page,/effectsV4: result\.effectsV4/);
});
test('sync reports warning without falsely saying both global books succeeded',()=>{
  const main=new FakeSpreadsheet();const system=new FakeSpreadsheet();
  system.insertSheet('ЭФФЕКТЫ_V4_СВОД').getRange('A1').setValue('other');
  Object.assign(context,{MAIN_SPREADSHEET_ID:'m',SYSTEM_SPREADSHEET_ID:'s'});
  const result=api.sync(entry,profile,effective,main,system);
  assert.equal(result.ok,false);
  assert.equal(result.tables.length,1);
  assert.equal(result.warnings.length,1);
  assert.match(result.warnings[0],/СИСТЕМА/);
});

test('primary cabinet visibly distinguishes live HP/MP and summed V4 max stats',()=>{
  assert.match(page,/const cabinetHealthStat = cabinetLive\?\.health \?\? data\.health/);
  assert.match(page,/const cabinetManaStat = cabinetLive\?\.mana \?\? data\.mana/);
  assert.match(page,/Итоговый макс\. HP с бонусами/);
  assert.match(page,/formatNumber\(v4Stats\.hp\)/);
  assert.match(page,/Итоговый макс\. MP с бонусами/);
  assert.match(page,/formatNumber\(v4Stats\.mp\)/);
  assert.match(page,/ИТОГОВЫЕ ПОКАЗАТЕЛИ/);
  assert.match(page,/EFFECT_STATS_V4\.map/);
  assert.match(page,/Текущие HP\/MP и их шкалы остаются фактическими значениями Google/);
  assert.doesNotMatch(page,/const cabinetHealthStat =.*v4Stats\.hp/);
  assert.doesNotMatch(page,/const cabinetManaStat =.*v4Stats\.mp/);
});
