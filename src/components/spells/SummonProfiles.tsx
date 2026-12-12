import React, { useState } from 'react';
import type { CanonicalSpell, SummonedCreature, SummonedAbility } from '../../lib/spellSchema';
import './summon-profiles.css';

type Creature = SummonedCreature & { artId?: string; quantity?: number; resourceMode?: 'individual' | 'shared' };
type Ability = SummonedAbility & { kind?: 'active' | 'passive'; durationRounds?: number; cooldownRounds?: number };
type ProfileSpell = Partial<CanonicalSpell> & { description?: string; slotIndex?: number };
export function visibleSpellEffect(spell: ProfileSpell): string {
  const text = String(spell.effect || spell.description || '').trim();
  if (!/^\s*Формат\s*:\s*spell-v[23]\b/im.test(text)) return text;
  const marker = /^\s*Эффект\s*:\s*/im.exec(text);
  return marker ? text.slice(marker.index + marker[0].length).trim() : '';
}
function numberLabel(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : 'Не задано';
}
function creatures(spell: ProfileSpell): Creature[] {
  return Array.isArray(spell.summonedCreatures) ? spell.summonedCreatures.filter(c => c && typeof c === 'object') : [];
}
function CreatureArt({ creature, thumbnail = false }: { creature?: Creature; thumbnail?: boolean }) {
  const imageId = creature?.artId;
  const src = typeof imageId === 'string' && /^[a-f0-9]{64}$/.test(imageId) ? `/.netlify/functions/summon-art?id=${imageId}` : '';
  const [failedSrc, setFailedSrc] = useState('');
  const hasArt = src && failedSrc !== src;
  const art = hasArt ? <img src={src} alt={thumbnail ? '' : creature?.name || 'Призыв'} loading="lazy" onError={() => setFailedSrc(src)}/> : <><svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true"><path d="M32 5 55 18v28L32 59 9 46V18Z M32 16 47 25v14L32 48 17 39V25Z M32 5v11m23 2-8 7m8 21-8-7M32 59V48M9 46l8-7M9 18l8 7" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="m32 23 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z" fill="currentColor"/></svg><span>Нет арта</span></>;
  const cls = `sira-summon-art${hasArt ? '' : ' sira-summon-placeholder'}${thumbnail ? ' sira-summon-thumbnail' : ''}`;
  return hasArt && !thumbnail ? <a className={cls} href={src} target="_blank" rel="noopener noreferrer" aria-label={`Открыть изображение: ${creature?.name || 'Призыв'}`}>{art}<span>Увеличить ↗</span></a> : <div className={cls}>{art}</div>;
}
function CreatureProfile({ creature }: { creature: Creature }) {
  const abilities: Ability[] = Array.isArray(creature.abilities) ? creature.abilities.filter(a => a && typeof a === 'object') : [];
  const [chosen,setChosen] = useState(0);
  const active = Math.min(chosen, Math.max(0,abilities.length-1));
  const ability = abilities[active];
  return <article className="sira-summon-profile">
    <div className="sira-summon-profile-top">
      <CreatureArt creature={creature}/>
      <div className="sira-summon-info">
        <span className="sira-summon-kicker">Существо{creature.quantity !== undefined ? ` ×${creature.quantity}` : ''}</span>
        <h4>{creature.name || 'Без названия'}</h4>
        {creature.resourceMode && <span className="sira-summon-kicker">{creature.resourceMode === 'shared' ? 'Общие ресурсы группы / стаи' : 'Ресурсы каждого экземпляра'}</span>}
        <div className="sira-summon-resources">
          <div className="sira-summon-hp"><span>♥ HP</span><strong>{numberLabel(creature.hp)}</strong></div>
          <div className="sira-summon-mp"><span>◆ MP</span><strong>{numberLabel(creature.mp)}</strong></div>
        </div>
        {creature.description && <p className="sira-summon-description">{creature.description}</p>}
      </div>
    </div>
    <div className="sira-summon-abilities">
      <h5>Способности <span>{abilities.length}</span></h5>
      {ability ? <><div className="sira-summon-ability-grid" role="group" aria-label="Выбрать способность">
        {abilities.map((a,i)=><button type="button" className="sira-summon-control sira-summon-skill" key={i} aria-pressed={i===active} onClick={()=>setChosen(i)}><span className="sira-summon-skill-index" aria-hidden="true">{String(i+1).padStart(2,'0')}</span><strong>{a.name || `Способность ${i+1}`}</strong></button>)}
      </div><div className="sira-summon-ability-body" aria-live="polite"><h5>{ability.name || `Способность ${active+1}`}</h5><div className="sira-summon-tags">
        {ability.kind && <span>{ability.kind==='active'?'Активная':'Пассивная'}</span>}
        <span>{ability.manaCost == null?'MP не задан':`${numberLabel(ability.manaCost)} MP`}</span>
        {ability.durationRounds !== undefined && <span>Длительность: {ability.durationRounds} ход.</span>}
        {ability.cooldownRounds !== undefined && <span>Перезарядка: {ability.cooldownRounds} ход.</span>}
      </div><p>{ability.effect || 'Эффект не указан.'}</p></div></> : <p className="sira-summon-empty">Способности не указаны.</p>}
    </div>
  </article>;
}
export default function SummonProfiles({ spell }: { spell: ProfileSpell }) {
  const [selected,setSelected]=useState(0);
  if (spell.form !== 'Призыв') return null;
  const profiles=creatures(spell);
  const current=Math.min(selected, Math.max(0, profiles.length-1));
  return <section className="sira-summon-profiles" aria-label="Призываемые существа">
    <header className="sira-summon-heading"><h3>Призываемые существа</h3><span>Количество призывов: {numberLabel(spell.summonCount)}</span></header>
    {profiles.length>1 && <div className="sira-summon-select" role="group" aria-label="Выбрать вид существа">{profiles.map((c,i)=><button type="button" key={i} className="sira-summon-control" aria-pressed={current===i} onClick={()=>setSelected(i)}>{c.name || `Существо ${i+1}`}{c.quantity!==undefined?` ×${c.quantity}`:''}</button>)}</div>}
    {profiles.length ? <CreatureProfile key={`${current}:${profiles[current].name}`} creature={profiles[current]}/> : <p className="sira-summon-empty">Профили существ ещё не заполнены. Действует описание заклинания.</p>}
  </section>;
}
function spellKey(spell: ProfileSpell, i:number) { return `${spell.slotIndex ?? i}:${spell.name || ''}`; }
export function SummonCollection({ spells }: { spells: ProfileSpell[] }) {
  const summons=spells.filter(s=>s.form==='Призыв');
  const [selection,setSelection]=useState('');
  const index=Math.max(0,summons.findIndex((s,i)=>spellKey(s,i)===selection));
  const selected=summons[index];
  if (!selected) return <p className="sira-summon-empty">Призывы пока не изучены.</p>;
  return <section className="sira-summon-profiles sira-summon-collection" aria-label="Коллекция призывов">
    <div className="sira-summon-tiles" role="group" aria-label="Выбрать призыв">{summons.map((s,i)=>{const cs=creatures(s);return <button type="button" key={spellKey(s,i)} className="sira-summon-control sira-summon-tile" aria-pressed={i===index} onClick={()=>setSelection(spellKey(s,i))}>
      <CreatureArt creature={cs[0]} thumbnail/><strong>{s.name || 'Без названия'}</strong><span>{cs.length>1?`${cs.length} вида / профиля`:cs.length===1?`${numberLabel(cs[0].hp)} HP`:'Без профиля'}</span>
    </button>;})}</div>
    <div className="sira-summon-selected" key={spellKey(selected,index)}>
      <h3>{selected.name || 'Без названия'}</h3>
      <div className="sira-summon-tags">{[selected.powerType,selected.castTime,selected.target,selected.rangeMeters!=null?`${selected.rangeMeters} м`:'',selected.durationMode==='Ходы'&&selected.durationRounds!=null?`${selected.durationRounds} ход.`:selected.durationMode].filter(Boolean).map((tag,i)=><span key={i}>{tag}</span>)}</div>
      {visibleSpellEffect(selected) && <p>{visibleSpellEffect(selected)}</p>}
      <SummonProfiles spell={selected}/>
      <div className="sira-summon-tags">{selected.basePower!=null&&<span>Базовая сила: {selected.basePower} ({selected.powerDie || 'd20'})</span>}<span>Мана призывателя: по классу</span></div>
    </div>
  </section>;
}
