// Display-only matching: explicit ID or a unique exact normalized title. Never modifies inventory.
const norm=s=>s.normalize('NFC').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[«»“”"]/g,'').replace(/\s+/g,' ').trim();
export function resolveArtifactRow(raw,catalog){
 if(typeof raw!=='string')return null;
 const cleaned=raw.trim().replace(/^СИРА\s+C9\s*[-–—]\s*/iu,'');
 const m=/^(ART-\d{4})(?:\s*[-–—·:]\s*|\s+|$)(.*)$/iu.exec(cleaned);
 const rest=m?m[2]:cleaned;
 const count=/(?:\s+(\d+)\s*шт\.?|\s*[×хx]\s*(\d+))$/iu.exec(rest);
 const title=count?rest.slice(0,count.index).trim():rest;
 const quantity=count?Number(count[1]||count[2]):null;
 if(m){const id=m[1].toUpperCase(),item=catalog.find(x=>x.id===id);return {id,item:item||null,title:title||item?.name||'Артефакт',quantity,explicit:true};}
 if(!title)return null;
 const hits=catalog.filter(x=>norm(x.name)===norm(title));if(hits.length!==1)return null;
 return {id:hits[0].id,item:hits[0],title,quantity,explicit:false};
}
