import {c9service} from './_shared/_artifact-stock-runtime-v495c9.mjs';
export default async function(){try{const api=c9service(),owner=await api.nextPending();if(owner){const v=await api.sync(owner);console.info('V495C9 SYNC',JSON.stringify({owner,status:v.sync?.status,pending:v.sync?.pending,reason:v.sync?.reason}));}return new Response(null,{status:204});}catch(e){console.error('V495C9 WORKER_BLOCKED',String(e?.code||e?.message||'error').slice(0,100));return new Response(null,{status:500});}}
export const config={schedule:'* * * * *'};
