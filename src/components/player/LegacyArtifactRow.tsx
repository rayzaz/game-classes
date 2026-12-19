import React,{useEffect,useState} from 'react';
import {ArtifactDescription,ArtifactImage,artifactDisplayName,artifactDisplayText,loadArtifactCatalog,type ArtifactSummary} from './ArtifactCatalogV492';
import {resolveArtifactRow} from './artifact-row-v110.mjs';
// Raw text is retained for ambiguous/individual objects. This is never a migration.
export default function LegacyArtifactRow({raw}:{raw:string}){
 const [catalog,setCatalog]=useState<ArtifactSummary[]>([]),[detail,setDetail]=useState(false);
 useEffect(()=>{let alive=true;loadArtifactCatalog().then(v=>{if(alive)setCatalog(v);},()=>{});return()=>{alive=false;};},[]);
 const match=resolveArtifactRow(raw,catalog);
 if(!match)return <span>{artifactDisplayText(raw)}</span>;
 const title=artifactDisplayName(match.title,match.id);
 return <><button className="sira110-legacy-row" type="button" onClick={()=>setDetail(true)} disabled={!match.item} aria-label={'Описание: '+title}>
 <div className="sira110-legacy-art"><ArtifactImage id={match.id}/></div><span className="sira110-legacy-copy"><strong>{title}</strong>{match.item&&<small>{match.item.rarity}</small>}{match.quantity!==null&&<small>{match.quantity} шт.</small>}</span></button>
 {detail&&<ArtifactDescription id={match.id} onClose={()=>setDetail(false)}/>}</>;
}
