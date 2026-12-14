import {runPilotSync} from './_shared/_pilot-equipment-cache-v49.mjs';
export default async function(){
  try{
    const result=await runPilotSync();
    if(result.pending||!['idle','not_initialized'].includes(result.status))console.info('V4941 EQUIPMENT SYNC '+JSON.stringify(result));
    return new Response(null,{status:204});
  }catch{console.error('V4941 EQUIPMENT SYNC FAILED '+JSON.stringify({status:'worker_error',reason:'BLOB_OR_QUEUE_FAILURE'}));return new Response(null,{status:500});}
}
export const config={schedule:'* * * * *'};
