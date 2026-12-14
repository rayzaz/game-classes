import {runPilotSyncBatch} from './_shared/_pilot-equipment-cache-v49.mjs';
export default async function(){
  try{
    const result=await runPilotSyncBatch({onResult:step=>{
      if(step.pending||!['idle','not_initialized'].includes(step.status))console.info('V495A EQUIPMENT SYNC '+JSON.stringify(step));
    }});
    if(result.processed>0)console.info('V495A EQUIPMENT BATCH '+JSON.stringify(result));
    return new Response(null,{status:204});
  }catch{console.error('V495A EQUIPMENT SYNC FAILED '+JSON.stringify({status:'worker_error',reason:'BLOB_OR_QUEUE_FAILURE'}));return new Response(null,{status:500});}
}
export const config={schedule:'* * * * *'};
