import React, { useEffect, useRef, useState } from 'react';

const API = '/.netlify/functions/summon-art';
async function makeJpeg(file: File): Promise<Blob> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12_000_000) throw Error('Выберите JPG, PNG или WebP до 12 МБ.');
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 60_000_000) throw Error('Слишком большое разрешение.');
    const scale = Math.min(1, 1080 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('Не удалось обработать изображение.');
    context.fillStyle = '#e7e5df'; context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for (const q of [.9,.78,.62,.48]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,'image/jpeg',q));
      if (blob && blob.size <= 750_000) return blob;
    }
    throw Error('Не удалось сжать изображение до 750 КБ.');
  } finally { bitmap.close(); }
}

export default function SummonArtEditor({ artId, onChange }: { artId?: string; onChange: (id: string | undefined) => void }) {
  const [busy,setBusy] = useState(false);
  const [staged,setStaged] = useState('');
  const [error,setError] = useState('');
  const [broken,setBroken] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const id = staged || artId || '';
  const src = /^[a-f0-9]{64}$/.test(id) ? `${API}?id=${id}` : '';
  async function upload(file?: File) {
    if (!file || busy) return;
    const ctrl = new AbortController(); abort.current = ctrl;
    setBusy(true);setError('');setStaged('');
    try {
      const jpeg = await makeJpeg(file);
      if (ctrl.signal.aborted) return;
      const response = await fetch(API,{method:'POST',headers:{'content-type':'image/jpeg'},body:jpeg,signal:ctrl.signal,credentials:'same-origin'});
      const result = await response.json();
      if (!response.ok || !result.ok || !/^[a-f0-9]{64}$/.test(result.artId)) throw Error(result.error || 'Арт не загружен.');
      if (!ctrl.signal.aborted) { setStaged(result.artId);setBroken(''); }
    } catch (e) { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (!ctrl.signal.aborted) setBusy(false); }
  }
  return <div className="gosmag-summon-art-editor">
    {src && broken !== src ? <a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt="Арт существа" onError={() => setBroken(src)}/></a> : <div className="gosmag-summon-art-empty">Арт не добавлен</div>}
    <div><label>Изображение<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const f=e.currentTarget.files?.[0]; e.currentTarget.value=''; void upload(f); }}/></label>
      <small>JPG, PNG или WebP. Изображение сжимается, в таблицу записывается только ID.</small>
      {busy && <p role="status">Загрузка изображения…</p>}
      {error && <p role="alert">{error}</p>}
      {staged && <div className="gosmag-summon-card-head"><button type="button" onClick={() => { onChange(staged);setStaged(''); }}>Применить арт к профилю</button><button type="button" onClick={() => setStaged('')}>Отмена</button></div>}
      {artId && !staged && <button type="button" disabled={busy} onClick={() => onChange(undefined)}>Убрать арт из профиля</button>}
      <small>Изменения профиля сохраняются общей кнопкой заклинания. Загрузка сама по себе его не меняет.</small>
    </div>
  </div>;
}
