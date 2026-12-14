import {runPilotSync} from './_shared/_pilot-equipment-cache-v49.mjs';
export default async function(){
  try{const result=await runPilotSync();if(!['idle','not_initialized'].includes(result.status))console.info('V494 EQUIPMENT SYNC '+JSON.stringify(result));return new Response(null,{status:204});}
  catch(e){console.error('V494 EQUIPMENT SYNC FAILED',e?.message);return new Response(null,{status:500});}
}
export const config={schedule:'* * * * *'};
