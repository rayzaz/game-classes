// One fixed non-game stack trial in the existing Lotta document. No new Blob key.
import {createStackState,validateStackState,planStackOperation,planStackConfirmation} from './_artifact-stack-model-v495c20.mjs';
const OWNER='lotta-farren', CATALOG='ART-0213';
export const trialSteps=Object.freeze([{id:'C27-LOTTA-01',type:'grant',catalogId:CATALOG,quantity:12},{id:'C27-LOTTA-02',type:'grant',catalogId:CATALOG,quantity:3},{id:'C27-LOTTA-03',type:'spend',catalogId:CATALOG,quantity:2},{id:'C27-LOTTA-04',type:'spend',catalogId:CATALOG,quantity:13}].map(Object.freeze));
const quantities=[0,12,15,13,0];
const cap={'equipment.headNeck':3,'equipment.torso':5,'equipment.shouldersArms':4,'equipment.belt':5,'equipment.back':3,'equipment.legsShoes':4};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=code=>{throw Object.assign(Error(code),{code});};
export const trialActive=t=>!!t&&t.ackCount<4;
export const trialQuantity=(t,k)=>t?.[k]?.[0]?.quantity||0;
export function verifyTrial(t){
  validateStackState(OWNER,t);
  if(!same(t.capacity,cap)||t.initial.length||t.history.length>4||!t.history.every((h,i)=>same(h.op,trialSteps[i]))||t.history.length-t.ackCount>1||trialQuantity(t,'desired')!==quantities[t.history.length]||trialQuantity(t,'confirmed')!==quantities[t.ackCount])fail('INVALID_TRIAL');
  return t;
}
export function queueTrial(t,step){
  if(!Number.isInteger(step)||step<1||step>4)fail('INVALID_TRIAL_STEP');
  const s=t?verifyTrial(t):createStackState(OWNER,[],cap);
  if(step<=s.history.length)return {state:s,replayed:true};
  if(step!==s.history.length+1||s.ackCount!==s.history.length)fail('TRIAL_WAIT_FOR_SYNC');
  return {state:verifyTrial(planStackOperation(OWNER,s,s.revision,trialSteps[step-1]).state),replayed:false};
}
export function checkTrialJob(t,job){
  verifyTrial(t);const h=t.history[t.ackCount],step=t.ackCount+1;
  if(!h||job.operation!=='stack-test'||job.id!==h.op.id||job.step!==step||job.beforeQuantity!==quantities[step-1]||job.afterQuantity!==quantities[step]||job.instanceId!=='PILOT-V495C27-LOTTA-ART-0213'||job.before!==job.after)fail('INVALID_TRIAL_JOB');
}
export function makeTrialJob(t,signature,now){const step=t.ackCount+1;return {id:trialSteps[step-1].id,operation:'stack-test',instanceId:'PILOT-V495C27-LOTTA-ART-0213',step,beforeQuantity:quantities[step-1],afterQuantity:quantities[step],before:signature,after:signature,createdAt:now()};}
export function confirmTrial(t,job,live){
  checkTrialJob(t,job);
  if(live?.trialStep!==job.step||live?.trialQuantity!==job.afterQuantity||live?.trialCell!=='AL61'||live?.trialId!=='PILOT-V495C27-LOTTA-ART-0213'||live?.trialReceiptCount!==job.step)fail('GAS_TRIAL_MIRROR_CONFLICT');
  // GAS verifies the exact physical cell, quantity, ID note and all unchanged pilot references.
  const mirror=t.desired.map(s=>({...s,quantity:live.trialQuantity}));
  return verifyTrial(planStackConfirmation(OWNER,t,job.id,{ownerId:OWNER,stacks:mirror}));
}
export function trialView(t){return t?{catalogId:CATALOG,instanceId:'PILOT-V495C27-LOTTA-ART-0213',name:'Сфера торнадо',testOnly:true,quantity:trialQuantity(t,'desired'),confirmedQuantity:trialQuantity(t,'confirmed'),step:t.history.length,ackCount:t.ackCount,active:trialActive(t)}:null;}
export async function trialGas(job,fetcher=fetch,env=process.env,timeoutMs=22000){
  const url=String(env.CHARACTER_SERVICE_URL||'').trim(),writeSecret=String(env.CHARACTER_WRITE_SECRET||'').trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)||!writeSecret)fail('GAS_CONFIG_MISSING');
  let r;try{r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(timeoutMs),body:JSON.stringify({action:'v495c27-lotta-stack-test',approval:'LOTTA_C27_TEST_ONLY',writeSecret,step:job.step,signature:job.before})});}catch(e){throw Object.assign(Error('GAS trial transport failure'),{pilotGasReason:['AbortError','TimeoutError'].includes(e?.name)?'GAS_TIMEOUT':'GAS_FETCH_FAILED'});}
  if(!r.ok)throw Object.assign(Error('GAS trial HTTP failure'),{pilotGasReason:'GAS_HTTP_'+r.status});
  let out;try{out=await r.json();}catch{throw Object.assign(Error('GAS trial invalid response'),{pilotGasReason:'GAS_NON_JSON'});}
  if(out?.ok!==true)throw Object.assign(Error('GAS trial rejected'),{pilotGasReason:'GAS_REJECTED'});
  return out;
}
