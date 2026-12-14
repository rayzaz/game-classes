import {withPilotOperation} from './_shared/_pilot-equipment-cache-v49.mjs';
import {isLotta,isPilotEvent,isPilotArtifact,pilotGas,pilotItems,pilotAutoItems} from './_shared/_lotta-equipment-v49.mjs';
import {
  getStore,
} from '@netlify/blobs';

import {
  json,
  readSession,
} from './_shared/_auth.mjs';

import {
  loadCharacterData,
} from './_shared/_event-access.mjs';


const EVENTS_STORE =
  'gosmag-events';

const SIGNUPS_STORE =
  'gosmag-event-signups';


function store(name) {
  return getStore({
    name,
    consistency:
      'strong',
  });
}


function cleanText(value) {
  return String(
    value ?? ''
  )
    .trim();
}


function validEventKey(key) {
  return /^events\/[0-9]+_[a-f0-9-]{36}$/i
    .test(
      cleanText(key)
    );
}


function resolveCharacterId(
  session,
  body
) {
  const ownCharacterId =
    cleanText(
      session?.cid
    )
      .toLowerCase();

  if (
    session?.role !==
    'admin'
  ) {
    return ownCharacterId;
  }

  return (
    cleanText(
      body?.characterId
    )
      .toLowerCase() ||
    ownCharacterId
  );
}


function asLoadoutItem(value) {
  if (
    !value ||
    typeof value !==
      'object' ||
    Array.isArray(value)
  ) {
    return null;
  }

  const id =
    cleanText(value.id);

  const name =
    cleanText(value.name);

  if (
    !id ||
    !name
  ) {
    return null;
  }

  return {
    ...value,
    id,
    name,
  };
}


function allLoadoutItems(loadout) {
  return [
    ...(
      Array.isArray(
        loadout?.equipment
      )
        ? loadout.equipment
        : []
    ),
    ...(
      Array.isArray(
        loadout?.inventory
      )
        ? loadout.inventory
        : []
    ),
  ]
    .map(
      asLoadoutItem
    )
    .filter(Boolean);
}


export default async function (
  request
) {
  if (
    request.method !==
    'POST'
  ) {
    return json(
      {
        ok: false,
        error:
          'Метод не поддерживается',
      },
      405
    );
  }

  try {
    const session =
      readSession(
        request
      );

    if (!session) {
      return json(
        {
          ok: false,
          error:
            'Сначала войдите в систему',
        },
        401
      );
    }

    let body;

    try {
      body =
        await request.json();
    } catch {
      return json(
        {
          ok: false,
          error:
            'Некорректный JSON',
        },
        400
      );
    }

    const key =
      cleanText(
        body?.key
      );

    if (
      !validEventKey(
        key
      )
    ) {
      return json(
        {
          ok: false,
          error:
            'Некорректный ключ ивента',
        },
        400
      );
    }

    const characterId =
      resolveCharacterId(
        session,
        body
      );

    if (!characterId) {
      return json(
        {
          ok: false,
          error:
            'У аккаунта не указан персонаж',
        },
        400
      );
    }

    const requestedSelections =
      Array.isArray(
        body?.items
      )
        ? body.items
            .map(
              value => {
                const id = cleanText(
                  value?.id
                );

                const quantity = Math.max(
                  1,
                  Math.trunc(
                    Number(
                      value?.quantity
                    ) || 1
                  )
                );

                return id
                  ? { id, quantity }
                  : null;
              }
            )
            .filter(Boolean)
        : (
            Array.isArray(
              body?.itemIds
            )
              ? body.itemIds
                  .map(
                    value => ({
                      id: cleanText(value),
                      quantity: 1,
                    })
                  )
                  .filter(
                    value => value.id
                  )
              : []
          );

    const selectionById = new Map();

    requestedSelections.forEach(
      selection => {
        selectionById.set(
          selection.id,
          selection
        );
      }
    );

    let selections = Array.from(
      selectionById.values()
    );

    if (
      selections.length >
      60
    ) {
      return json(
        {
          ok: false,
          error:
            'На один ивент нельзя выбрать больше 60 разных позиций.',
        },
        400
      );
    }

    const eventsStore =
      store(
        EVENTS_STORE
      );

    const initialEvent =
      await eventsStore.get(
        key,
        {
          type:
            'json',
          consistency:
            'strong',
        }
      );

    const perform = async (publishSnapshot=()=>{},serverState) => {
      const event = isLotta(characterId)&&isPilotEvent(initialEvent)
        ? await eventsStore.get(key,{type:'json',consistency:'strong'}) : initialEvent;
      if(isPilotEvent(initialEvent)&&(!event||event.id!==initialEvent.id||!isPilotEvent(event)))
        return json({ok:false,error:'Тестовый ивент изменился. Обновите страницу.'},409);
    if (event && isPilotEvent(event) && !isLotta(characterId)) return json({ok:false,error:'Тестовый ивент доступен только Лотте'},403);
    if (!event) {
      return json(
        {
          ok: false,
          error:
            'Ивент не найден',
        },
        404
      );
    }

    if (
      event.status !==
        'published' &&
      event.status !==
        'active'
    ) {
      return json(
        {
          ok: false,
          error:
            'Снаряжение можно менять только до завершения ивента.',
        },
        409
      );
    }

    if (isLotta(characterId) && isPilotEvent(event) && event.status !== 'published') {
      return json({ok:false,error:'Экипировка тестового ивента уже зафиксирована.'},409);
    }

    const eventId =
      cleanText(
        event.id
      );

    if (!eventId) {
      throw new Error(
        'У ивента отсутствует ID'
      );
    }

    const signupStore =
      store(
        SIGNUPS_STORE
      );

    const signupKey =
      `signups/${eventId}/${characterId}`;

    const signup =
      await signupStore.get(
        signupKey,
        {
          type:
            'json',
          consistency:
            'strong',
        }
      );

    if (
      !signup ||
      signup.status !==
        'registered'
    ) {
      return json(
        {
          ok: false,
          error:
            'Сначала запишитесь на ивент.',
        },
        409
      );
    }

    /*
      Выбранные id сами по себе не считаем доверенными.
      Получаем живой инвентарь из Google и сохраняем только
      descriptor тех экземпляров, которые реально существуют сейчас.
    */
    const pilotState=isLotta(characterId)?(isPilotEvent(event)?serverState:await pilotGas()):null;
    if(pilotState&&isPilotEvent(event))publishSnapshot(pilotState);
    let sourceItems;
    if(isLotta(characterId)&&isPilotEvent(event)){
      // Preserve live validation of ordinary/consumable selections. Managed equipment
      // is exclusively projected from the durable server state, never a stale sheet.
      const oldPilotIds=new Set(allLoadoutItems(signup.loadout).filter(isPilotArtifact).map(i=>i.id));
      const currentPilotIds=new Set(pilotState.eventItems.filter(isPilotArtifact).map(i=>i.id));
      const needsLegacy=selections.some(i=>!oldPilotIds.has(i.id)&&!currentPilotIds.has(i.id));
      const legacy=needsLegacy?(await pilotGas()).eventItems.filter(i=>!isPilotArtifact(i)):[];
      sourceItems=[...legacy,...pilotState.eventItems.filter(isPilotArtifact)];
    }else sourceItems=isLotta(characterId)?pilotItems(pilotState.eventItems,event):(await loadCharacterData(characterId))?.eventInventoryItems;
    const liveItems =
      Array.isArray(
        sourceItems
      )
        ? sourceItems
            .map(
              asLoadoutItem
            )
            .filter(Boolean)
        : [];

    const liveById =
      new Map(
        liveItems.map(
          item => [
            item.id,
            item,
          ]
        )
      );

    if(isLotta(characterId)&&isPilotEvent(event)){
      const oldPilotIds=new Set(allLoadoutItems(signup.loadout).filter(isPilotArtifact).map(i=>i.id));
      const auto=pilotAutoItems(liveItems,event);
      const autoIds=new Set(auto.map(i=>i.id));
      selections=selections.filter(i=>!oldPilotIds.has(i.id)&&!autoIds.has(i.id));
      selections.push(...auto.map(i=>({id:i.id,quantity:1})));
    }
    const missing =
      selections
        .map(
          selection =>
            selection.id
        )
        .filter(
          id =>
            !liveById.has(id)
        );

    if (
      missing.length >
      0
    ) {
      return json(
        {
          ok: false,
          error:
            'Один из выбранных предметов уже изменился или исчез из Google-инвентаря. Обновите страницу и выберите вещи заново.',
        },
        409
      );
    }

    /*
      Израсходованные предметы оставляем в записи ивента как историю.
      Игрок не может вернуть их в инвентарь снятием галочки.
    */
    const consumedItems =
      allLoadoutItems(
        signup.loadout
      )
        .filter(
          item =>
            Boolean(
              cleanText(
                item.consumedAt
              )
            )
        );

    const consumedIds =
      new Set(
        consumedItems.map(
          item =>
            item.id
        )
      );

    const selectedItems =
      selections
        .filter(
          selection =>
            !consumedIds.has(
              selection.id
            )
        )
        .map(
          selection => {
            const item =
              liveById.get(
                selection.id
              );

            if (!item) {
              return null;
            }

            const availableQuantity =
              Math.max(
                1,
                Math.trunc(
                  Number(
                    item.availableQuantity
                  ) || 1
                )
              );

            if (
              selection.quantity >
              availableQuantity
            ) {
              throw new Error(
                `У предмета «${item.displayName || item.name}» доступно ${availableQuantity}, а выбрано ${selection.quantity}. Обновите страницу.`
              );
            }

            return {
              ...item,
              selectedQuantity:
                selection.quantity,
              selectedAt:
                new Date()
                  .toISOString(),
            };
          }
        )
        .filter(Boolean);

    const selectedUnits =
      selectedItems.reduce(
        (sum, item) =>
          sum +
          Math.max(
            1,
            Number(
              item.selectedQuantity
            ) || 1
          ),
        0
      );

    if (
      selectedUnits >
      60
    ) {
      return json(
        {
          ok: false,
          error:
            'На один ивент нельзя взять больше 60 единиц предметов.',
        },
        400
      );
    }

    const combined =
      [
        ...consumedItems,
        ...selectedItems,
      ];

    const loadout = {
      equipment:
        combined.filter(
          item =>
            cleanText(
              item.group
            ) ===
            'equipment'
        ),

      inventory:
        combined.filter(
          item =>
            cleanText(
              item.group
            ) !==
            'equipment'
        ),
    };

    const updated = {
      ...signup,
      loadout,
      updatedAt:
        new Date()
          .toISOString(),
    };

    await signupStore.setJSON(
      signupKey,
      updated
    );

    return json({
      ok: true,
      characterId,
      eventId,
      loadout,
    });

    };
    return isLotta(characterId)&&isPilotEvent(initialEvent)
      ? await withPilotOperation(perform) : await perform();

  } catch (
    error
  ) {
    console.error(
      'player-event-loadout error:',
      error
    );

    return json(
      {
        ok: false,
        error:
          error?.message ||
          'Не удалось сохранить снаряжение на ивент',
      },
      error?.code==='PILOT_BUSY'?409:500
    );
  }
}
