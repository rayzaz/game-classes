import {json,readSession} from './_shared/_auth.mjs';
import {CATALOG_VERSION,artifacts,byArtifactId,artifactSummary} from './_shared/_artifact-catalog-v492.mjs';
export default async function(request){
  if(request.method!=='GET')return json({ok:false,error:'Метод не поддерживается'},405);
  const session=readSession(request);
  if(!session)return json({ok:false,error:'Войдите в личный кабинет'},401);
  if(session.role!=='admin'&&session.cid!=='lotta-farren')return json({ok:false,error:'Каталог пока доступен только в пилоте'},403);
  const id=new URL(request.url).searchParams.get('id');
  if(id!==null){const item=byArtifactId.get(id);return item?json({ok:true,version:CATALOG_VERSION,item}):json({ok:false,error:'Артефакт не найден'},404);}
  return json({ok:true,version:CATALOG_VERSION,items:artifacts.map(artifactSummary)});
}
