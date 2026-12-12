import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';
import { json, readSession } from './_shared/_auth.mjs';

const ID = /^[a-f0-9]{64}$/;
const MAX = 750000;
async function capability() {
  const raw = process.env.CHARACTER_SERVICE_URL;
  if (!raw) return false;
  const url = new URL(raw); url.searchParams.set('action','summon-profiles-v46');url.searchParams.set('_',String(Date.now()));
  const response = await fetch(url,{headers:{accept:'application/json'},cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(15000)});
  const result = await response.json().catch(()=>null);
  return response.ok && result?.ok === true && result?.summonProfileVersion === 46;
}
const store = () => getStore({name:'gosmag-summon-art-v1',consistency:'strong'});
const error = (message,status) => json({ok:false,error:message},status,{'cache-control':'no-store'});
// Assets are immutable and content-addressed. They are accessible only to
// portal sessions, like other portal portraits; there is no remote URL fetch.
export default async function(request) {
  try {
    const session = readSession(request);
    if (!session) return error('Сначала войдите в портал',401);
    const url = new URL(request.url);
    if (request.method === 'GET') {
      if (url.searchParams.get('capability') === '1') return json({ok:true,ready:await capability()},200,{'cache-control':'no-store'});
      const id = url.searchParams.get('id') || '';
      if (!ID.test(id)) return error('Неверный ID арта',400);
      const bytes = await store().get(`art/${id}`,{type:'arrayBuffer',consistency:'strong'});
      if (!bytes) return error('Арт не найден',404);
      return new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.byteLength),'cache-control':'private, max-age=86400','x-content-type-options':'nosniff'}});
    }
    if (request.method !== 'POST') return error('Метод не поддерживается',405);
    if (!['admin','player'].includes(session.role) || !session.sub) return error('Недостаточно прав',403);
    const origin = request.headers.get('origin');
    if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') return error('Недопустимый источник запроса',403);
    if (request.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') return error('Требуется JPEG',415);
    const length = Number(request.headers.get('content-length') || 0);
    if (length > MAX) return error('Размер превышает 750 КБ',413);
    const reader = request.body?.getReader();
    if (!reader) return error('Не передано изображение',400);
    const parts = [];let total = 0;
    try { while (true) { const {done,value} = await reader.read();if(done)break;total += value.byteLength;if(total > MAX){await reader.cancel();return error('Размер превышает 750 КБ',413);}parts.push(Buffer.from(value)); } } finally {reader.releaseLock();}
    const bytes = Buffer.concat(parts,total);
    if (bytes.length < 16 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return error('Некорректный JPEG',400);
    if (!await capability()) return error('Сервис хранения V4.6 ещё не опубликован. Арт не сохранён.',409);
    const artId = createHash('sha256').update(bytes).digest('hex');
    const key = `art/${artId}`;
    const s = store();
    await s.set(key,Uint8Array.from(bytes).buffer,{onlyIfNew:true,metadata:{contentType:'image/jpeg'}});
    const actual = await s.get(key,{type:'arrayBuffer',consistency:'strong'});
    if (!actual || createHash('sha256').update(Buffer.from(actual)).digest('hex') !== artId) throw Error('Readback failed');
    return json({ok:true,artId},200,{'cache-control':'no-store'});
  } catch(e) {console.error('summon-art',e);return error('Не удалось обработать арт',500);}
}
