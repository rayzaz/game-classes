import {getStore} from '@netlify/blobs';
import {readSession} from './_shared/_auth.mjs';
import {byArtifactId} from './_shared/_artifact-catalog-v492.mjs';
import {createImageHandler} from './_shared/_artifact-images-v109.mjs';
export default createImageHandler({storeFor:()=>getStore({name:'sira-artifact-images-v109',consistency:'strong'}),sessionFor:readSession,ids:new Set(byArtifactId.keys())});
