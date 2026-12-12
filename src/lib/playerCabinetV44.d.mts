import type { StatsV4 } from './characterEffectsV4';
type Skill = { name:string; description:string; unlockLevel:number; unlocked:boolean; progress:number };
type Point = { label:string; icon:string; actual:number; top:number; percent:number };
export function projectCabinetSkills(skills: readonly Skill[], level:number, progressPercent:number): Skill[];
export function projectCabinetRadar(points:readonly Point[], stats:Partial<StatsV4>|undefined, maxHp:number, maxMp:number):Point[];
export function visibleCabinetRadar(points: readonly Point[]): Point[];
export function resolveCabinetClass<T extends { id:string; name:string; image?:string }>(value:string, catalog:readonly T[]): T | undefined;
