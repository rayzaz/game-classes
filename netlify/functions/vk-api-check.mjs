import { json, readSession } from './_shared/_auth.mjs';

// Admin-only, read-only connectivity test. No bank, spreadsheet or blob writes.
export default async function handler(request) {
  if (request.method !== 'GET') return json({ok:false,error:'method_not_allowed'},405);
  let session;
  try { session = readSession(request); }
  catch { return json({ok:false,error:'authentication_unavailable'},503); }
  if (!session) return json({ok:false,error:'authorization_required'},401);
  if (session.role !== 'admin') return json({ok:false,error:'admin_required'},403);
  const token = String(process.env.SIRA_VK_API_TOKEN || '').trim();
  if (!token) return json({ok:false,error:'vk_token_not_configured'},503);
  const method = 'utils.resolveScreenName';
  try {
    const response = await fetch('https://api.vk.com/method/'+method, {
      method:'POST', redirect:'error',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({screen_name:'blackclover_blackcontinen',v:'5.199',access_token:token}),
      signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) return json({ok:false,method,error:'vk_http_error',httpStatus:response.status},502);
    const data = await response.json();
    // Never return or log VK's raw error: request_params may contain the token.
    if (data?.error) return json({ok:false,method,error:'vk_api_error',vkErrorCode:Number(data.error.error_code)||null},502);
    const r = data?.response;
    if (!r || r.object_id !== 216393016 || !['group','page','event'].includes(r.type)) {
      return json({ok:false,method,error:'unexpected_resolution'},502);
    }
    return json({ok:true,method,groupId:r.object_id,type:r.type,readOnly:true});
  } catch { return json({ok:false,method,error:'vk_request_failed'},502); }
}
