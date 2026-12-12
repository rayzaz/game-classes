import React, {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  spellCalculationLabel,
  spellDurationLabel,
  spellSpatialLabels,
  type CanonicalSpell,
} from '../../lib/spellSchema';

import SummonProfiles, { visibleSpellEffect } from '../spells/SummonProfiles';
import SpellEditor, { type EditorSpell } from './AdminSpellEditor';
import './admin-spell-requests.css';


const API =
  '/.netlify/functions/admin-spell-requests';


type SpellRequest = {
  id: string;
  characterId: string;
  characterName: string;
  playerLogin: string;
  requestType:
    | 'new'
    | 'upgrade';
  cost: number;
  status:
    | 'pending'
    | 'processing'
    | 'approved'
    | 'rejected';
  spellIndex: number | null;
  sourceSpell?: CanonicalSpell | null;
  proposedSpell?: CanonicalSpell | null;
  approvedSpell?: CanonicalSpell | null;
  reviewedSpell?: CanonicalSpell | null;
  reviewCost?: number | null;
  reviewRevision?: number;
  reviewedAt?: string;
  reviewedBy?: string;
  pointsAtSubmission: number;
  pointsBefore: number | null;
  pointsAfter: number | null;
  appliedSpellIndex: number | null;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  adminNote?: string;
};


type ResponseData = {
  ok: boolean;
  requests: SpellRequest[];
  counts: {
    pending: number;
    approved: number;
    rejected: number;
  };
  error?: string;
};


type HitRule =
  | 'pending'
  | 'required'
  | 'none';


function formatDate(
  value?: string
) {
  if (!value) return '';

  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return '';
  }

  return new Intl.DateTimeFormat(
    'ru-RU',
    {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }
  ).format(date);
}


async function readJson(
  response: Response
) {
  return response
    .json()
    .catch(() => ({}));
}


function SpellPreview({
  spell,
}: {
  spell?: CanonicalSpell | null;
}) {
  if (!spell) {
    return (
      <div className="admin-spell-request-empty">
        Данные заклинания не найдены.
      </div>
    );
  }

  return (
    <div className="admin-spell-request-preview">
      <div className="admin-spell-request-preview-head">
        <div>
          <span>{spell.powerType}</span>
          <h4>{spell.name}</h4>
        </div>

        <b>
          {spell.basePower == null
            ? 'без d20'
            : `d20: ${spell.basePower}`}
        </b>
      </div>

      <div className="admin-spell-request-meta">
        {spellSpatialLabels(
          spell
        ).map(label => (
          <span key={label}>
            {label}
          </span>
        ))}
        <span>
          {spellDurationLabel(
            spell
          )}
        </span>
      </div>

      <p>
        {(spell.form === 'Призыв' ? visibleSpellEffect(spell) : spell.effect) ||
          'Эффект не указан.'}
      </p>

      <SummonProfiles spell={spell}/>
      <small>
        {spellCalculationLabel(
          spell
        )}{' '}
        · мана по классу
      </small>
    </div>
  );
}


function reviewPrice(request: SpellRequest) {
  return request.reviewCost ?? request.cost;
}

function validPrice(value: string) {
  const number = Number(value);
  return value.trim() !== '' && Number.isSafeInteger(number) && number >= 0 && number <= 9999;
}

function spellForReview(request: SpellRequest): CanonicalSpell | null {
  return request.reviewedSpell || request.proposedSpell || null;
}

function editorSpell(spell: CanonicalSpell): EditorSpell {
  return { ...spell, slotIndex: 0, valid: true, issues: [] };
}

export default function AdminSpellRequests() {
  const [data, setData] =
    useState<ResponseData | null>(
      null
    );

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const [showHistory, setShowHistory] =
    useState(false);

  const [busyId, setBusyId] =
    useState('');

  const [notes, setNotes] =
    useState<Record<string, string>>(
      {}
    );

  const [hitRules, setHitRules] =
    useState<Record<string, HitRule>>(
      {}
    );

  const [editingId, setEditingId] = useState('');
  const [draftCosts, setDraftCosts] = useState<Record<string, string>>({});


  async function load(
    silent = false
  ) {
    if (!silent) {
      setLoading(true);
    }

    try {
      const response =
        await fetch(
          `${API}?t=${Date.now()}`,
          {
            method: 'GET',
            cache: 'no-store',
          }
        );

      const result =
        await readJson(
          response
        ) as ResponseData;

      if (
        !response.ok ||
        !result?.ok
      ) {
        throw new Error(
          result?.error ||
          'Не удалось загрузить заявки на заклинания'
        );
      }

      setData(result);
      setError('');

    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : String(loadError)
      );

    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }


  useEffect(
    () => {
      void load();

      const timer =
        window.setInterval(
          () => {
            void load(true);
          },
          20_000
        );

      return () =>
        window.clearInterval(
          timer
        );
    },
    []
  );


  const pending =
    useMemo(
      () =>
        (data?.requests || [])
          .filter(
            request =>
              request.status ===
              'pending'
          ),
      [data]
    );

  const history =
    useMemo(
      () =>
        (data?.requests || [])
          .filter(
            request =>
              request.status ===
                'approved' ||
              request.status ===
                'rejected'
          )
          .slice(0, 30),
      [data]
    );


  async function saveReview(request: SpellRequest, spell: CanonicalSpell) {
    const costRaw = draftCosts[request.id] ?? String(reviewPrice(request));
    if (!validPrice(costRaw)) {
      setError('Стоимость — целое число от 0 до 9999 баллов.');
      return;
    }
    // The rolled base for a submitted spell cannot be changed through admin review.
    const oldBase = request.proposedSpell?.basePower;
    if (oldBase != null && spell.basePower !== oldBase) {
      setError('Базовую силу d20, уже закреплённую в заявке, изменять нельзя.');
      return;
    }
    setBusyId(request.id);
    setError('');
    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          requestId: request.id,
          decision: 'save-review',
          expectedReviewRevision: request.reviewRevision ?? 0,
          editedSpell: spell,
          cost: Number(costRaw),
        }),
      });
      const result = await readJson(response) as {ok?: boolean; error?: string};
      if (!response.ok || !result.ok) throw new Error(result.error || 'Не удалось сохранить правки заявки');
      setEditingId('');
      setDraftCosts(current => { const next = { ...current }; delete next[request.id]; return next; });
      if (spell.target !== 'На себя') {
        setHitRules(current => ({ ...current, [request.id]: spell.requiresHit ? 'required' : 'none' }));
      }
      await load(true);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : String(reviewError));
      // If request was changed remotely, refresh before any new action.
      await load(true);
    } finally {
      setBusyId('');
    }
  }

  async function decide(
    request: SpellRequest,
    decision:
      | 'approve'
      | 'reject'
  ) {
    const proposed = spellForReview(request);
    const costRaw = draftCosts[request.id] ?? String(reviewPrice(request));
    if (decision === 'approve' && !validPrice(costRaw)) {
      setError('Стоимость — целое число от 0 до 9999 баллов.');
      return;
    }
    if (decision === 'approve' && editingId === request.id) {
      setError('Сначала сохраните изменения заклинания или закройте редактор.');
      return;
    }

    const hitRule =
      hitRules[request.id] ||
      'pending';

    if (
      decision === 'approve' &&
      proposed?.target !==
        'На себя' &&
      hitRule === 'pending'
    ) {
      setError(
        'Перед одобрением выберите правило попадания.'
      );
      return;
    }

    if (decision === 'approve' && !window.confirm(
      `Одобрить «${proposed?.name || 'заклинание'}» для «${request.characterName}» и списать ${Number(costRaw)} баллов прокачки?`
    )) return;

    setBusyId(
      request.id
    );
    setError('');

    try {
      const response =
        await fetch(
          API,
          {
            method: 'POST',
            headers: {
              'content-type':
                'application/json; charset=utf-8',
            },
            body: JSON.stringify({
              requestId:
                request.id,
              decision,
              hitRule,
              expectedReviewRevision: request.reviewRevision ?? 0,
              cost: decision === 'approve' ? Number(costRaw) : undefined,
              adminNote:
                notes[request.id] ||
                '',
            }),
          }
        );

      const result =
        await readJson(
          response
        ) as {
          ok?: boolean;
          error?: string;
        };

      if (
        !response.ok ||
        !result?.ok
      ) {
        throw new Error(
          result?.error ||
          'Не удалось сохранить решение'
        );
      }

      setNotes(
        current => {
          const next = {
            ...current,
          };
          delete next[
            request.id
          ];
          return next;
        }
      );

      setHitRules(
        current => {
          const next = {
            ...current,
          };
          delete next[
            request.id
          ];
          return next;
        }
      );

      setDraftCosts(current => { const next = { ...current }; delete next[request.id]; return next; });
      await load(true);

    } catch (decisionError) {
      setError(
        decisionError instanceof Error
          ? decisionError.message
          : String(
              decisionError
            )
      );

    } finally {
      setBusyId('');
    }
  }


  return (
    <div className="admin-spell-requests">
      <div className="admin-spell-requests-head">
        <div>
          <div className="admin-kicker">
            ЗАЯВКИ ИГРОКОВ
          </div>
          <h3>
            Покупка и улучшение заклинаний
          </h3>
          <p>
            Игрок отправляет заявку по обычной цене (3 балла за новое, 5 за улучшение). Ты можешь исправить заклинание и установить цену от 0 до 9999 баллов. Google спишет указанную сумму только после одобрения.
          </p>
        </div>

        <button
          type="button"
          className="admin-button"
          onClick={() =>
            void load()
          }
          disabled={loading}
        >
          ↻ Обновить
        </button>
      </div>

      <div className="admin-spell-request-stats">
        <div className="pending">
          <span>На рассмотрении</span>
          <b>
            {data?.counts.pending ||
              0}
          </b>
        </div>
        <div className="approved">
          <span>Одобрено</span>
          <b>
            {data?.counts.approved ||
              0}
          </b>
        </div>
        <div className="rejected">
          <span>Отклонено</span>
          <b>
            {data?.counts.rejected ||
              0}
          </b>
        </div>
      </div>

      {error ? (
        <div className="admin-spell-request-error">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-spell-request-empty">
          Загружаю заявки…
        </div>
      ) : pending.length ? (
        <div className="admin-spell-request-list">
          {pending.map(
            request => {
              const proposed = spellForReview(request);
              const costRaw = draftCosts[request.id] ?? String(reviewPrice(request));
              const isEditing = editingId === request.id;
              const isBusy = busyId === request.id;

              return (
                <article
                  className="admin-spell-request-card"
                  key={request.id}
                >
                  <div className="admin-spell-request-card-head">
                    <div>
                      <span>
                        {request.requestType ===
                        'upgrade'
                          ? `↑ Улучшение заклинания #${request.spellIndex}`
                          : '＋ Новое заклинание'}
                      </span>
                      <h4>
                        {request.characterName}
                      </h4>
                      <small>
                        {request.playerLogin ||
                          'игрок'}{' '}
                        · {formatDate(
                          request.createdAt
                        )}
                      </small>
                    </div>

                    <div className="admin-spell-request-price">
                      <b>
                        {reviewPrice(request)}
                      </b>
                      <span>
                        баллов
                      </span>
                      <small>
                        было {request.pointsAtSubmission}
                      </small>
                    </div>
                  </div>

                  {request.requestType ===
                    'upgrade' &&
                  request.sourceSpell ? (
                    <details className="admin-spell-request-before">
                      <summary>
                        Показать текущую версию до улучшения
                      </summary>
                      <SpellPreview
                        spell={
                          request.sourceSpell
                        }
                      />
                    </details>
                  ) : null}

                  {request.reviewedSpell && request.proposedSpell ? (
                    <details className="admin-spell-request-before">
                      <summary>Показать первоначальный вариант игрока</summary>
                      <SpellPreview spell={request.proposedSpell} />
                    </details>
                  ) : null}

                  <div className="admin-spell-request-proposed">
                    <span>{request.reviewedSpell ? 'ВЕРСИЯ ПОСЛЕ ПРАВОК АДМИНИСТРАТОРА' : 'ПРЕДЛОЖЕННАЯ ВЕРСИЯ'}</span>
                    <SpellPreview spell={proposed} />
                    {request.reviewedAt ? (
                      <small>Изменено: {formatDate(request.reviewedAt)} · {request.reviewedBy || 'администратор'}</small>
                    ) : null}
                  </div>

                  <div className="admin-spell-request-review">
                    <label className="admin-spell-request-cost-input">
                      <span>Списать при одобрении · баллов прокачки (0 = бесплатно)</span>
                      <input type="number" min="0" max="9999" step="1"
                        value={costRaw} disabled={isBusy}
                        onChange={event => setDraftCosts(current => ({...current, [request.id]: event.target.value}))}
                      />
                      <small>Цена заявки игрока: {request.cost}. Текущая цена одобрения: {reviewPrice(request)}.</small>
                    </label>
                    <div className="admin-spell-request-review-buttons">
                      <button type="button" className="admin-button" disabled={isBusy || !proposed}
                        onClick={() => setEditingId(current => current === request.id ? '' : request.id)}>
                        {isEditing ? 'Закрыть редактор' : '✎ Исправить заклинание'}
                      </button>
                      <button type="button" className="admin-button" disabled={isBusy || isEditing || !validPrice(costRaw) || !proposed}
                        onClick={() => { if (proposed) void saveReview(request, proposed); }}>
                        Сохранить цену
                      </button>
                    </div>
                  </div>

                  {isEditing && proposed ? (
                    <SpellEditor key={`${request.id}-${request.reviewRevision || 0}`}
                      initial={editorSpell(proposed)} className="" saving={isBusy}
                      heading="ИСПРАВЛЕНИЕ ЗАЯВКИ ИГРОКА" saveLabel="Сохранить исправленное заклинание и цену"
                      onCancel={() => setEditingId('')}
                      onSave={spell => void saveReview(request, spell)}
                    />
                  ) : null}

                  {proposed?.target !==
                  'На себя' ? (
                    <label className="admin-spell-request-hit">
                      <span>
                        Правило попадания · обязательно перед одобрением
                      </span>
                      <select
                        value={
                          hitRules[
                            request.id
                          ] ||
                          'pending'
                        }
                        onChange={event =>
                          setHitRules(
                            current => ({
                              ...current,
                              [request.id]:
                                event.target.value as HitRule,
                            })
                          )
                        }
                      >
                        <option value="pending">
                          Выберите решение…
                        </option>
                        <option value="required">
                          Нужен d20 против сложности цели
                        </option>
                        <option value="none">
                          Проверка попадания не нужна
                        </option>
                      </select>
                    </label>
                  ) : (
                    <div className="admin-spell-request-self-hit">
                      На себя · проверка попадания не нужна
                    </div>
                  )}

                  <label className="admin-spell-request-note">
                    <span>
                      Комментарий игроку · необязательно
                    </span>
                    <textarea
                      rows={2}
                      value={
                        notes[
                          request.id
                        ] || ''
                      }
                      onChange={event =>
                        setNotes(
                          current => ({
                            ...current,
                            [request.id]:
                              event.target.value,
                          })
                        )
                      }
                      placeholder="Например: слишком большая область, подай ещё раз с меньшим радиусом."
                    />
                  </label>

                  <div className="admin-spell-request-actions">
                    <button
                      type="button"
                      className="admin-button danger"
                      disabled={
                        busyId ===
                        request.id
                      }
                      onClick={() =>
                        void decide(
                          request,
                          'reject'
                        )
                      }
                    >
                      Отклонить · 0 баллов
                    </button>

                    <button
                      type="button"
                      className="admin-button primary"
                      disabled={
                        busyId === request.id ||
                        isEditing ||
                        !validPrice(costRaw) ||
                        (
                          proposed?.target !==
                            'На себя' &&
                          (
                            hitRules[
                              request.id
                            ] ||
                            'pending'
                          ) ===
                            'pending'
                        )
                      }
                      onClick={() =>
                        void decide(
                          request,
                          'approve'
                        )
                      }
                    >
                      {busyId ===
                      request.id
                        ? 'Применяю…'
                        : `Одобрить · списать ${costRaw}`}
                    </button>
                  </div>
                </article>
              );
            }
          )}
        </div>
      ) : (
        <div className="admin-spell-request-empty ready">
          Новых заявок нет.
        </div>
      )}

      <div className="admin-spell-request-history-toggle">
        <button
          type="button"
          className="admin-button"
          onClick={() =>
            setShowHistory(
              current =>
                !current
            )
          }
        >
          {showHistory
            ? 'Скрыть историю'
            : `История решений · ${history.length}`}
        </button>
      </div>

      {showHistory ? (
        <div className="admin-spell-request-history">
          {history.map(request => (
            <article
              key={request.id}
              className={
                request.status
              }
            >
              <div>
                <span>
                  {request.status ===
                  'approved'
                    ? '✓ Одобрено'
                    : '× Отклонено'}
                </span>
                <strong>
                  {request.characterName} · {request.approvedSpell?.name || request.proposedSpell?.name || 'Заклинание'}
                </strong>
                <small>
                  {formatDate(
                    request.resolvedAt
                  )}{' '}
                  · {request.resolvedBy || 'администратор'}
                </small>
              </div>

              <div>
                {request.status ===
                'approved' ? (
                  <b>
                    −{request.cost} · осталось {request.pointsAfter ?? '—'}
                  </b>
                ) : (
                  <b>
                    0 · баллы сохранены
                  </b>
                )}

                {request.adminNote ? (
                  <small>
                    {request.adminNote}
                  </small>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
