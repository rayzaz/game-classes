import {getStore} from '@netlify/blobs';
import {readSession} from './_shared/_auth.mjs';
import {createSandboxHandler,SANDBOX_STORE} from './_shop/sandbox-v110.mjs';
export default createSandboxHandler({sessionFor:readSession,storeFor:()=>getStore({name:SANDBOX_STORE,consistency:'strong'})});
