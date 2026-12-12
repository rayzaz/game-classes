import { getStore } from '@netlify/blobs';
import { timingSafeEqual } from 'node:crypto';

// Receive only community-authored evening reports. No bank calls or credits.
const GROUP=216393016;
const TAG=/(?:^|[^\p{L}\p{N}_])#Evening_post(?![\p{L}\p{N}_])/iu;
const LIMIT=512*1024;
const reply=(body,status=200)=>new Response(body,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
function same(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false;
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
}
async function readBody(request){
  if(Number(request.headers.get('content-length')||0)>LIMIT)throw new Error('size');
  const reader=request.body?.getReader();
  if(!reader)throw new Error('body');
  const chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>LIMIT){await reader.cancel();throw new Error('size');}chunks.push(Buffer.from(value));}}
  finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks,total).toString('utf8'));
}
export default async function(request){
  if(request.method!=='POST')return reply('method not allowed',405);
  const secret=process.env.SIRA_VK_CALLBACK_SECRET;
  const confirmation=process.env.SIRA_VK_CALLBACK_CONFIRMATION;
  if(!secret||secret.length<24||!confirmation)return reply('not configured',503);
  let event;
  try{event=await readBody(request);}catch(e){return reply('invalid body',e.message==='size'?413:400);}
  if(!event||typeof event!=='object'||Array.isArray(event)||event.group_id!==GROUP)return reply('forbidden',403);
  // VK's initial confirmation request may omit secret (as shown in its UI).
  if(event.type==='confirmation'){
    if(event.secret!==undefined&&!same(event.secret,secret))return reply('forbidden',403);
    return reply(confirmation);
  }
  if(!same(event.secret,secret))return reply('forbidden',403);
  if(event.type!=='wall_post_new')return reply('ok');
  const post=event.object?.post??event.object;
  if(!post||post.owner_id!==-GROUP||post.from_id!==-GROUP||!Number.isSafeInteger(post.id)||post.id<1)return reply('ok');
  if(typeof post.text!=='string'||!TAG.test(post.text))return reply('ok');
  if(!Number.isSafeInteger(post.date)||post.date<=0||post.date>Math.floor(Date.now()/1000)+300)return reply('invalid post date',400);
  const key='posts/'+GROUP+'_'+post.id;
  const record={schemaVersion:1,groupId:GROUP,postId:post.id,ownerId:post.owner_id,fromId:post.from_id,postedAt:post.date,receivedAt:new Date().toISOString(),text:post.text,url:'https://vk.ru/wall-'+GROUP+'_'+post.id,eventId:typeof event.event_id==='string'?event.event_id:null};
  try{
    const store=getStore({name:'sira-vk-evening-inbox-v1',consistency:'strong'});
    // Immutable first receipt per post. Retries cannot create another entry.
    await store.setJSON(key,record,{onlyIfNew:true});
    const saved=await store.get(key,{type:'json',consistency:'strong'});
    if(!saved||saved.groupId!==GROUP||saved.postId!==post.id||typeof saved.text!=='string')throw new Error('readback');
    console.info('SIRA VK EVENING RECEIVED',GROUP,post.id);
    return reply('ok');
  }catch{console.error('SIRA VK EVENING STORAGE FAILED',GROUP,post.id);return reply('storage unavailable',503);}
}
