import {applyRaceV4,normalizeRaceV4,DEFAULT_RACE_V4,type CharacterEffectsV4} from '../../lib/characterEffectsV4';

// A legacy non-human record can arrive without a source. Make an editor-only
// source; never write until the administrator explicitly saves the profile.
export function editableRaceProfile(profile:CharacterEffectsV4):CharacterEffectsV4 {
  const race=normalizeRaceV4(profile.race);
  if(race===DEFAULT_RACE_V4||profile.sources.some(s=>s.kind==='race'&&!s.archived))return profile;
  return applyRaceV4(profile,race);
}
// Display the active racial source immediately after the race selector.
// Keep original indices so editing one source cannot change another.
export function orderedEffectSources(profile:CharacterEffectsV4){
  const indexed=profile.sources.map((source,i)=>({source,i}));
  return [...indexed.filter(x=>x.source.kind==='race'&&!x.source.archived),...indexed.filter(x=>x.source.kind!=='race'||x.source.archived)];
}
