// C.2.1: internal CAS repository for the stack model. No store is opened here.
// Do not connect to production until migration, identity, event locks and mirror verification are implemented.
import {isDeepStrictEqual as equal} from 'node:util';
import {ownerIdValid,digest,EQUIPMENT_SLOTS} from './_artifact-ownership-v495b.mjs';
import {createStackState,validateStackState,planStackOperation,planStackConfirmation} from './_artifact-stack-model-v495c20.mjs';
const fail=code=>{throw Object.assign(new Error(code),{code});};
const validEtag=s=>typeof s==='string'&&s.trim().length>0;
const clone=x=>JSON.parse(JSON.stringify(x));
const key=owner=>'artifact-stack-v495c21/'+owner;
const checkOwner=owner=>{if(!ownerIdValid(owner))fail('INVALID_OWNER');if(owner==='lotta-farren')fail('LEGACY_OWNER');};
export function createStackRepository(store,{approvedOwners}={}){
  if(!store||typeof store.getWithMetadata!=='function'||typeof store.setJSON!=='function')fail('INVALID_STORE');
  if(!Array.isArray(approvedOwners)||!approvedOwners.length)fail('APPROVAL_REQUIRED');
  const allowed=new Set();for(const owner of approvedOwners){checkOwner(owner);if(allowed.has(owner))fail('INVALID_APPROVAL');allowed.add(owner);}
  function authorize(owner){checkOwner(owner);if(!allowed.has(owner))fail('OWNER_NOT_APPROVED');}
  async function load(owner){
    authorize(owner);let out;
    try{out=await store.getWithMetadata(key(owner),{type:'json',consistency:'strong'});}catch{fail('STORE_READ_FAILED');}
    if(out===null)return null;
    if(!out||!validEtag(out.etag))fail('INVALID_STORE_RESPONSE');
    const state=clone(validateStackState(owner,out.data));return {state,etag:out.etag};
  }
  async function required(owner){const c=await load(owner);if(!c)fail('NOT_INITIALIZED');return c;}
  async function save(owner,state,etag){
    authorize(owner);validateStackState(owner,state);let out;
    try{out=await store.setJSON(key(owner),clone(state),etag===null?{onlyIfNew:true}:{onlyIfMatch:etag});}catch{fail('WRITE_UNCONFIRMED');}
    if(out?.modified===false)fail('STALE_STATE');
    if(out?.modified!==true||!validEtag(out.etag))fail('WRITE_UNCONFIRMED');
    return clone(state);
  }
  return Object.freeze({
    async read(owner){return (await load(owner))?.state??null;},
    async initialize(owner,entries,capacity){
      authorize(owner);
      // Validate original shape before normalizing key order. Import only already approved homogeneous stacks.
      createStackState(owner,entries,capacity);
      const proposed=createStackState(owner,entries,Object.fromEntries(EQUIPMENT_SLOTS.map(k=>[k,capacity[k]])));
      const current=await load(owner);
      if(current){if(!equal(current.state.initial,proposed.initial)||!equal(current.state.capacity,proposed.capacity))fail('IMPORT_CONFLICT');return current.state;}
      return save(owner,proposed,null);
    },
    async change(owner,expectedRevision,op){
      const c=await required(owner);const r=planStackOperation(owner,c.state,expectedRevision,op);
      const state=r.replayed?c.state:await save(owner,r.state,c.etag);
      return {state,replayed:r.replayed,receipt:clone(r.receipt)};
    },
    // Internal trusted caller ONLY. The mirror must be independently read and authenticated by a future worker.
    async confirmHead(owner,operationId,mirror){
      const c=await required(owner),s=c.state;
      const i=s.history.findIndex(j=>j.op.id===operationId);
      if(i>=0&&i<s.ackCount){
        if(!mirror||!equal(Object.keys(mirror).sort(),['ownerId','stacks'])||mirror.ownerId!==owner||!Array.isArray(mirror.stacks)||digest(mirror.stacks)!==s.history[i].after)fail('MIRROR_CONFLICT');
        return {state:s,replayed:true};
      }
      return {state:await save(owner,planStackConfirmation(owner,s,operationId,mirror),c.etag),replayed:false};
    },
    async pendingHead(owner){const {state:s}=await required(owner);const head=s.history[s.ackCount];return head?{ownerId:owner,revision:s.revision,pending:s.history.length-s.ackCount,receipt:clone(head)}:null;}
  });
}
