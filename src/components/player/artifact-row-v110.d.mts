type Entry={id:string;name:string;rarity:string;category:string;slotKey:string|null;mechanicsStatus:string;activeDrop:false};
export function resolveArtifactRow(raw:string,catalog:Entry[]):{id:string;item:Entry|null;title:string;quantity:number|null;explicit:boolean}|null;
