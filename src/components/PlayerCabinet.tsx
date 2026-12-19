import LegacyArtifactRow from './player/LegacyArtifactRow';
import React, { useEffect, useState, } from 'react';
import SummonProfiles, { SummonCollection, visibleSpellEffect } from './spells/SummonProfiles';
import PlayerEvents from './player/PlayerEvents';
import LottaEquipmentPilot from './player/LottaEquipmentPilot';
import {C9PlayerInventory} from './player/ManagedStockC9';
import InventoryArtifactPurchases from './player/InventoryArtifactPurchases';
import PlayerSpellDevelopment from './player/PlayerSpellDevelopment';
import ExamRegistrationCard from './player/ExamRegistrationCard';
import CharacterFamilyTree from './player/CharacterFamilyTree';
import { SPELL_SCHEMA_VERSION, spellCalculationLabel, spellDurationLabel, spellSpatialLabels, type CanonicalSpell } from '../lib/spellSchema';
import { EFFECT_STATS_V4, effectsV4Text, type CharacterEffectsV4, type StatsV4 } from '../lib/characterEffectsV4';
import './player/player-character-themes.css';
import './player/player-character-effects-v4.css';
import './player/player-cabinet-v44.css';
import { projectCabinetSkills, projectCabinetRadar, visibleCabinetRadar, resolveCabinetClass } from '../lib/playerCabinetV44.mjs';
import { CLASSES } from '../data/classes';

const PLAYER_CABINET_API = '/.netlify/functions/character-data';
const ADMIN_CABINET_API = '/.netlify/functions/admin-character-data';
const PLAYER_LIVE_HP_MP_API = '/.netlify/functions/character-live-state';
const PLAYER_FAST_CORE_API = '/.netlify/functions/character-fast-state';

type Props = {
    onBack: () => void;
    characterId: string;
    adminView?: boolean;
    initialView?: 'cabinet' | 'events';
};

type ClassSkill = {
    name: string;
    description: string;
    unlockLevel: number;
    unlocked: boolean;
    progress: number;
};

type SpecialSkill = {
    name: string;
    description: string;
};

type PersonalSpell = Partial<CanonicalSpell> & {
    slotIndex?: number;
    name: string;
    description: string;
    valid?: boolean;
    legacy?: boolean;
    issues?: Array<{ field: string; message: string }>;
};

type BattleStats = {
    attack: number;
    defense: number;
    healing: number;
    buff: number;
    debuff: number;
    potions: number;
    summon: number;
    movement: number;
    speedModifier: number;
    physical: number;
    other: number;
};

type RadarPoint = {
    label: string;
    icon: string;
    actual: number;
    top: number;
    percent: number;
};

type PchkStat = {
    current: number;
    max: number;
    percent: number;
};

type PchkData = {
    protection: PchkStat;
    senses: PchkStat;
    control: PchkStat;
};

type InventoryData = {
    equipment: {
        headNeck: string[];
        torso: string[];
        shouldersArms: string[];
        belt: string[];
        back: string[];
        legsShoes: string[];
    };

    storage: {
        potions: string[];
        amulets: string[];
        securities: string[];
        miscellaneous: string[];
    };
};

type FastCore = {
    characterId: string;
    observedAt: string;
    name: string;
    level: { current: number; experience: number; progress: number };
    upgradePoints?: number;
};

type LiveHpMp = {
    characterId: string;
    observedAt: string;
    health: { current: number; max: number };
    mana: { current: number; max: number };
};

type CharacterData = {
    ok: boolean;

    character: {
        name: string;
        player: string;
        rank: string;
        squad: string;
        className: string;
        magicType: string;
        portrait?: string;
    };

    profile?: {
        height: string;
        weight: string;
        age: string;
        build: string;
        history: string;
    };

    level: {
        current: number;
        experience: number;
        progress: number;
    };

    upgradePoints: number;

    pchk: PchkData;

    health: {
        current: number;
        max: number;
    };

    mana: {
        current: number;
        max: number;
    };

    battle: BattleStats;

    battleRadar: RadarPoint[];

    classSkills: ClassSkill[];
    classBaseFeature?: ClassSkill | null;
    classPerksCatalog?: {ready:boolean;source:string};

    specialSkills: SpecialSkill[];

    effectsV4?: CharacterEffectsV4;
    effectiveStatsV4?: { stats: StatsV4; breakdown: Record<string, {base:number;flat:number;percent:number;total:number}> };

    spells: PersonalSpell[];

    inventory: InventoryData;

    money: {
        juli: number;
        salary: number;
        savings: number;
        extraIncome: number;
        extraExpenses: number;
        balance: number;
    };

    updatedAt?: string;
};


function formatNumber(
    value: number,
    digits = 2
) {
    return new Intl.NumberFormat(
        'ru-RU',
        {
            maximumFractionDigits:
                digits,
        }
    ).format(
        value ?? 0
    );
}


function SectionTitle({
    eyebrow,
    title,
    meta,
}: {
    eyebrow: string;
    title: React.ReactNode;
    meta?: React.ReactNode;
}) {
    return (
        <div className="nero-section-head">

            <div>

                {eyebrow ? <div className="nero-kicker">{eyebrow}</div> : null}

                <h2>
                    {title}
                </h2>

            </div>

            {
                meta
                    ? (
                        <div className="nero-section-meta">
                            {meta}
                        </div>
                    )
                    : null
            }

        </div>
    );
}


function CharacterPortrait({
    characterId,
    name,
    portrait,
}: {
    characterId: string;
    name: string;
    portrait?: string;
}) {
    const [
        failedIndex,
        setFailedIndex,
    ] =
        useState(
            0
        );

    const initials =
        String(
            name ||
            characterId ||
            '?'
        )
            .split(
                /\s+/
            )
            .filter(
                Boolean
            )
            .slice(
                0,
                2
            )
            .map(
                part =>
                    part[0]
            )
            .join(
                ''
            )
            .toUpperCase();

    const safeCharacterId =
        encodeURIComponent(
            characterId ||
            'unknown'
        );

    const tablePortrait =
        String(
            portrait ||
            ''
        ).trim();

    const localPortrait =
        `/cards/characters/${safeCharacterId}.jpg`;

    const portraitCandidates =
        [
            tablePortrait,
            localPortrait,
        ]
            .filter(
                (value, index, values) =>
                    Boolean(value) &&
                    values.indexOf(value) === index
            );

    const activePortrait =
        portraitCandidates[
            failedIndex
        ] ||
        '';

    useEffect(
        () => {
            setFailedIndex(
                0
            );
        },
        [
            safeCharacterId,
            tablePortrait,
        ]
    );

    return (
        <div className="nero-portrait-shell">

            {
                activePortrait
                    ? (
                        <img
                            src={
                                activePortrait
                            }

                            alt={
                                name
                            }

                            onError={
                                () =>
                                    setFailedIndex(
                                        current =>
                                            current + 1
                                    )
                            }
                        />
                    )
                    : (
                        <div
                            style={{
                                width:
                                    '100%',

                                height:
                                    '100%',

                                display:
                                    'grid',

                                placeItems:
                                    'center',

                                fontSize:
                                    42,

                                fontWeight:
                                    900,

                                letterSpacing:
                                    '-0.04em',
                            }}
                        >
                            {
                                initials ||
                                '?'
                            }
                        </div>
                    )
            }

            <div
                className="nero-portrait-glow"
                aria-hidden
            />

        </div>
    );
}


function BattleCard({
    icon,
    label,
    value,
}: {
    icon: string;
    label: string;
    value: number;
}) {
    return (
        <div className="nero-battle-card">

            <div className="nero-battle-label">

                <span>
                    {icon}
                </span>

                <span>
                    {label}
                </span>

            </div>

            <strong>
                {
                    formatNumber(
                        value
                    )
                }
            </strong>

        </div>
    );
}


function BattleRadar({ points }: { points: RadarPoint[] }) {
    const items = visibleCabinetRadar(points);
    const barList = (className: string) => <div className={className}>
        {items.map((item, index) => <div className="sira-radar-legend-item" key={item.label}>
            <div><span>{index + 1}. {item.icon} {item.label}</span><strong>{formatNumber(item.percent, 1)}%</strong></div>
            <div className="sira-radar-legend-track"><span style={{width: `${Math.min(100, Math.max(0, item.percent))}%`}}/></div>
        </div>)}
    </div>;
    if (!items.length) return <div className="nero-empty">Нет ненулевых характеристик для диаграммы.</div>;
    if (items.length < 3) return <div className="nero-radar-wrap">{barList('sira-radar-fallback')}<div className="nero-radar-note">Доля от предельного значения характеристики.</div></div>;
    const width = 620, height = 490, cx = 310, cy = 245, radius = 150;
    const point = (index: number, ratio: number) => {
        const angle = -Math.PI / 2 + index * 2 * Math.PI / items.length;
        return {x: cx + Math.cos(angle) * radius * ratio, y: cy + Math.sin(angle) * radius * ratio};
    };
    const polygon = (ratios: number[]) => ratios.map((ratio, i) => {const p = point(i, ratio); return `${p.x},${p.y}`;}).join(' ');
    return <div className="nero-radar-wrap sira-battle-radar">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Диаграмма ненулевых боевых характеристик" className="nero-radar">
            {[.25,.5,.75,1].map(ring => <polygon key={ring} points={polygon(items.map(() => ring))} fill="none" stroke="currentColor" strokeOpacity={ring === 1 ? .55 : .22} strokeWidth={ring === 1 ? 1.5 : 1}/>)}
            {items.map((item,i) => {const p=point(i,1); return <line key={item.label} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="currentColor" strokeOpacity=".23"/>;})}
            <polygon points={polygon(items.map(item => Math.min(1, Math.max(0, item.percent / 100))))} fill="currentColor" fillOpacity=".16" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/>
            {items.map((item,i) => {const p=point(i,1.30); const value=point(i,Math.min(1,Math.max(0,item.percent/100))); return <g key={item.label}>
                <circle cx={value.x} cy={value.y} r="3" fill="currentColor"/>
                <text className="sira-radar-axis-label" x={p.x} y={p.y-5} textAnchor="middle" fill="currentColor" fontSize="17" fontWeight="600"><tspan x={p.x}>{item.icon} {item.label}</tspan><tspan x={p.x} dy="21" fontWeight="700">{formatNumber(item.percent,1)}%</tspan></text>
                <text className="sira-radar-axis-index" x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" fill="currentColor" fontSize="27" fontWeight="700">{i+1}</text>
            </g>;})}
        </svg>
        {barList('sira-radar-mobile-legend')}
        <div className="nero-radar-note">Доля от предельного значения каждой характеристики. Нулевые оси скрыты.</div>
    </div>;
}

function PchkTriangle({
    data,
}: {
    data: PchkData;
}) {
    const width =
        520;

    const height =
        420;

    const center = {
        x: 260,
        y: 230,
    };

    const vertices = {
        protection: {
            x: 260,
            y: 55,
        },

        senses: {
            x: 75,
            y: 340,
        },

        control: {
            x: 445,
            y: 340,
        },
    };

    const scaledPoint =
        (
            vertex: {
                x: number;
                y: number;
            },

            percent:
                number
        ) => {

            const ratio =
                Math.max(
                    0,

                    Math.min(
                        1,

                        (
                            percent ||
                            0
                        ) /
                        100
                    )
                );

            return {
                x:
                    center.x +
                    (
                        vertex.x -
                        center.x
                    ) *
                    ratio,

                y:
                    center.y +
                    (
                        vertex.y -
                        center.y
                    ) *
                    ratio,
            };
        };

    const protectionPoint =
        scaledPoint(
            vertices.protection,
            data.protection.percent
        );

    const sensesPoint =
        scaledPoint(
            vertices.senses,
            data.senses.percent
        );

    const controlPoint =
        scaledPoint(
            vertices.control,
            data.control.percent
        );

    const polygon =
        [
            protectionPoint,
            sensesPoint,
            controlPoint,
        ]
            .map(
                point =>
                    `${point.x},${point.y}`
            )
            .join(
                ' '
            );

    return (
        <div className="nero-radar-wrap">

            <svg
                viewBox={
                    `0 0 ${width} ${height}`
                }

                role="img"

                aria-label="Диаграмма Покрова, Чувства и Контроля"

                className="nero-radar"
            >

                {
                    [
                        0.25,
                        0.5,
                        0.75,
                        1,
                    ].map(
                        ratio => {

                            const points =
                                [
                                    vertices.protection,
                                    vertices.senses,
                                    vertices.control,
                                ]
                                    .map(
                                        vertex => {

                                            const point =
                                                scaledPoint(
                                                    vertex,
                                                    ratio *
                                                    100
                                                );

                                            return (
                                                `${point.x},${point.y}`
                                            );
                                        }
                                    )
                                    .join(
                                        ' '
                                    );

                            return (
                                <polygon
                                    key={
                                        ratio
                                    }

                                    points={
                                        points
                                    }

                                    fill="none"

                                    stroke="currentColor"

                                    strokeOpacity={
                                        ratio ===
                                            1
                                            ? 0.34
                                            : 0.13
                                    }

                                    strokeWidth={
                                        ratio ===
                                            1
                                            ? 1.5
                                            : 1
                                    }
                                />
                            );
                        }
                    )
                }

                {
                    Object
                        .values(
                            vertices
                        )
                        .map(
                            (
                                vertex,
                                index
                            ) => (
                                <line
                                    key={
                                        index
                                    }

                                    x1={
                                        center.x
                                    }

                                    y1={
                                        center.y
                                    }

                                    x2={
                                        vertex.x
                                    }

                                    y2={
                                        vertex.y
                                    }

                                    stroke="currentColor"

                                    strokeOpacity="0.14"
                                />
                            )
                        )
                }

                <polygon
                    points={
                        polygon
                    }

                    fill="currentColor"

                    fillOpacity="0.16"

                    stroke="currentColor"

                    strokeWidth="3"

                    strokeLinejoin="round"
                />

                <text
                    x="260"
                    y="28"

                    textAnchor="middle"

                    fill="currentColor"

                    fontSize="15"

                    fontWeight="700"
                >
                    Покров
                </text>

                <text
                    x="260"
                    y="45"

                    textAnchor="middle"

                    fill="currentColor"

                    className="sira-pchk-axis-value"
                    fontSize="12"
                >
                    {
                        formatNumber(
                            data.protection.current,
                            0
                        )
                    }{' '}
                    /{' '}
                    {
                        formatNumber(
                            data.protection.max,
                            0
                        )
                    }{' '}
                    ·{' '}
                    {
                        formatNumber(
                            data.protection.percent,
                            1
                        )
                    }
                    %
                </text>

                <text
                    x="58"
                    y="370"

                    textAnchor="start"

                    fill="currentColor"

                    fontSize="15"

                    fontWeight="700"
                >
                    Чувство
                </text>

                <text
                    x="58"
                    y="389"

                    textAnchor="start"

                    fill="currentColor"

                    className="sira-pchk-axis-value"
                    fontSize="12"
                >
                    {
                        formatNumber(
                            data.senses.current,
                            0
                        )
                    }{' '}
                    /{' '}
                    {
                        formatNumber(
                            data.senses.max,
                            0
                        )
                    }{' '}
                    ·{' '}
                    {
                        formatNumber(
                            data.senses.percent,
                            1
                        )
                    }
                    %
                </text>

                <text
                    x="462"
                    y="370"

                    textAnchor="end"

                    fill="currentColor"

                    fontSize="15"

                    fontWeight="700"
                >
                    Контроль
                </text>

                <text
                    x="462"
                    y="389"

                    textAnchor="end"

                    fill="currentColor"

                    className="sira-pchk-axis-value"
                    fontSize="12"
                >
                    {
                        formatNumber(
                            data.control.current,
                            0
                        )
                    }{' '}
                    /{' '}
                    {
                        formatNumber(
                            data.control.max,
                            0
                        )
                    }{' '}
                    ·{' '}
                    {
                        formatNumber(
                            data.control.percent,
                            1
                        )
                    }
                    %
                </text>

            </svg>

            <div className="sira-pchk-mobile-values">
                {([['Покров', data.protection], ['Чувство', data.senses], ['Контроль', data.control]] as const).map(([label, stat]) => <div key={label}><span>{label}</span><strong>{formatNumber(stat.current,0)} / {formatNumber(stat.max,0)} · {formatNumber(stat.percent,1)}%</strong></div>)}
            </div>
            <div className="nero-radar-note">
                Покров, Чувство и Контроль — развитие относительно максимума.
            </div>

        </div>
    );
}


function InventoryCategory({
    icon,
    title,
    items,
}: {
    icon: string;
    title: string;
    items: string[];
}) {
    return (
        <article className="nero-inventory-card">

            <div className="nero-inventory-title">

                <span>
                    {icon}
                </span>

                <span>
                    {title}
                </span>

            </div>

            {
                items.length >
                    0
                    ? (
                        <div className="nero-item-list">

                            {
                                items.map(
                                    (
                                        item,
                                        index
                                    ) => (
                                        <div
                                            className="nero-item"

                                            key={
                                                `${title}-${item}-${index}`
                                            }
                                        >
                                            {['Голова и шея','Торс','Плечи и руки','Пояс','Спина','Ноги и обувь','Амулеты'].includes(title)?<LegacyArtifactRow raw={item}/>:item}
                                        </div>
                                    )
                                )
                            }

                        </div>
                    )
                    : (
                        <div className="nero-empty">
                            Пусто
                        </div>
                    )
            }

        </article>
    );
}


function MoneyCard({
    label,
    value,
    prefix = '',
}: {
    label: string;
    value: number;
    prefix?: string;
}) {
    return (
        <article className="nero-money-card">

            <span>
                {label}
            </span>

            <strong>
                {prefix}

                {
                    formatNumber(
                        value,
                        0
                    )
                }
            </strong>

            <small>
                юли
            </small>

        </article>
    );
}


export default function PlayerCabinet({
    onBack,
    characterId,
    adminView = false,
    initialView = 'cabinet',
}: Props) {

   const characterThemeClass =
    characterId ===
        'ren'
        ? 'player-theme-ren'
        : characterId ===
            'lumin'
            ? 'player-theme-lumin'
            : characterId ===
                'nero'
                ? ''
                : 'player-theme-default';

    const [
        data,
        setData,
    ] =
        useState<
            CharacterData |
            null
        >(
            null
        );

    const cabinetTabs = [
        ['overview', 'Обзор'], ['stats', 'Характеристики'], ['pchk', 'ПЧК'],
        ['class', 'Классовое развитие'], ['heritage', 'Раса и особенности'],
        ['grimoire', 'Гримуар'], ['inventory', 'Инвентарь'], ['finance', 'Финансы'],
    ] as const;
    const [cabinetTab, setCabinetTab] = useState<typeof cabinetTabs[number][0]>('overview');
    const [grimoireTab, setGrimoireTab] = useState<'spells' | 'summons'>('spells');
    useEffect(() => { setCabinetTab('overview'); }, [characterId]);
    const [liveHpMp, setLiveHpMp] = useState<LiveHpMp | null>(null);
    const [fastCore, setFastCore] = useState<FastCore | null>(null);

    // Lightweight Google-derived level/XP/name: no personal-sheet reads per viewer.
    useEffect(() => {
        let active = true;
        let busy = false;
        const loadFastCore = async () => {
            if (busy || document.hidden) return;
            busy = true;
            const query = adminView ? `?characterId=${encodeURIComponent(characterId)}` : '';
            try {
                const response = await fetch(`${PLAYER_FAST_CORE_API}${query}`, {
                    cache: 'no-store', credentials: 'same-origin',
                });
                if (!active || !response.ok) return;
                const result = await response.json();
                if (!active) return;
                if (result.ok === true && result.available === true &&
                    result.characterId === characterId && typeof result.name === 'string' &&
                    Number.isInteger(result.level?.current) &&
                    Number.isFinite(result.level?.experience) &&
                    Number.isFinite(result.level?.progress) &&
                    (result.upgradePoints === undefined ||
                        (Number.isSafeInteger(result.upgradePoints) && result.upgradePoints >= 0))) {
                    setFastCore(previous => previous !== null &&
                        previous.observedAt === result.observedAt &&
                        previous.characterId === result.characterId ? previous : result as FastCore);
                } else if (result.ok === true && result.available === false) {
                    setFastCore(null);
                }
            } catch (_) {
                // Failure does not block the normal Character DB cabinet.
            } finally {
                busy = false;
            }
        };
        setFastCore(null);
        void loadFastCore();
        const timer = window.setInterval(() => { void loadFastCore(); }, 20_000);
        window.addEventListener('focus', loadFastCore);
        document.addEventListener('visibilitychange', loadFastCore);
        return () => {
            active = false;
            window.clearInterval(timer);
            window.removeEventListener('focus', loadFastCore);
            document.removeEventListener('visibilitychange', loadFastCore);
        };
    }, [characterId, adminView]);


    // The lightweight live state never triggers a heavy Google character read.
    // It only overrides HP/MP when a fresh, server-validated snapshot exists.
    useEffect(() => {
        let active = true;
        const loadLiveHpMp = async () => {
            if (typeof document !== 'undefined' && document.hidden) return;
            const query = adminView ? `?characterId=${encodeURIComponent(characterId)}` : '';
            try {
                const response = await fetch(`${PLAYER_LIVE_HP_MP_API}${query}`, {
                    cache: 'no-store',
                    credentials: 'same-origin',
                });
                if (!active || !response.ok) return;
                const result = await response.json();
                if (!active) return;
                if (result.ok === true && result.available === true &&
                    result.characterId === characterId &&
                    Number.isFinite(result.health?.current) && Number.isFinite(result.health?.max) &&
                    Number.isFinite(result.mana?.current) && Number.isFinite(result.mana?.max)) {
                    setLiveHpMp(prev => prev && prev.characterId === result.characterId &&
                        prev.observedAt === result.observedAt ? prev : result as LiveHpMp);
                } else if (result.ok === true && result.available === false) {
                    setLiveHpMp(null); // fallback to normal Character DB during initial rollout/outage
                }
            } catch (_) {
                // Network failures do not break the player cabinet.
            }
        };
        setLiveHpMp(null);
        void loadLiveHpMp();
        const timer = window.setInterval(() => { void loadLiveHpMp(); }, 20_000);
        window.addEventListener('focus', loadLiveHpMp);
        document.addEventListener('visibilitychange', loadLiveHpMp);
        return () => {
            active = false;
            window.clearInterval(timer);
            window.removeEventListener('focus', loadLiveHpMp);
            document.removeEventListener('visibilitychange', loadLiveHpMp);
        };
    }, [characterId, adminView]);

    const [
        error,
        setError,
    ] =
        useState(
            ''
        );

    const [
        loading,
        setLoading,
    ] =
        useState(
            true
        );

    const [
        view,
        setView,
    ] =
        useState<
            'cabinet' |
            'events' |
            'family'
        >(
            initialView
        );

    const [
        refreshVersion,
        setRefreshVersion,
    ] =
        useState(
            0
        );


    useEffect(
        () => {

            setLoading(
                true
            );

            setError(
                ''
            );

            setData(
                null
            );

            const apiUrl =
                adminView
                    ? `${ADMIN_CABINET_API}?characterId=${encodeURIComponent(characterId)}&t=${Date.now()}`
                    : `${PLAYER_CABINET_API}?t=${Date.now()}`;

            fetch(
                apiUrl,
                {
                    cache:
                        'no-store',
                }
            )
                .then(
                    response => {

                        if (
                            !response.ok
                        ) {
                            throw new Error(
                                `Ошибка HTTP: ${response.status}`
                            );
                        }

                        return (
                            response.json()
                        );
                    }
                )
                .then(
                    result => {

                        if (
                            !result.ok
                        ) {
                            throw new Error(
                                result.error ||
                                'Таблица вернула ошибку'
                            );
                        }

                        setData(
                            result as
                            CharacterData
                        );

                        setLoading(
                            false
                        );
                    }
                )
                .catch(
                    err => {

                        setError(
                            err?.message ||
                            String(
                                err
                            )
                        );

                        setLoading(
                            false
                        );
                    }
                );

        },
        [
            adminView,
            characterId,
            refreshVersion,
        ]
    );


    // SIRA_E3_AUTOREFRESH: refresh non-financial Character DB fields in an open cabinet.
    useEffect(() => {
        let active = true;
        let busy = false;
        const refreshDetails = async () => {
            if (!active || busy || document.hidden || view !== 'cabinet') return;
            busy = true;
            try {
                const url = adminView
                    ? `${ADMIN_CABINET_API}?characterId=${encodeURIComponent(characterId)}&e3=1&t=${Date.now()}`
                    : `${PLAYER_CABINET_API}?e3=1&t=${Date.now()}`;
                const response = await fetch(url, {
                    cache: 'no-store', credentials: 'same-origin',
                });
                if (!active || !response.ok) return;
                const result = await response.json() as CharacterData;
                if (!active || result.ok !== true || !result.character ||
                    !result.pchk || !result.battle || !Array.isArray(result.battleRadar) ||
                    !Array.isArray(result.classSkills) || !Array.isArray(result.specialSkills) ||
                    !Array.isArray(result.spells) || !result.inventory) return;

                setData(previous => {
                    if (!previous) return previous; // Initial load owns loading/error state.
                    const before = Date.parse(previous.updatedAt || '');
                    const after = Date.parse(result.updatedAt || '');
                    if (Number.isFinite(before) && Number.isFinite(after) && after < before) {
                        return previous; // Never regress to an older Character DB snapshot.
                    }
                    const oldFields = [previous.character, previous.profile, previous.pchk,
                        previous.battle, previous.battleRadar, previous.classSkills, previous.classBaseFeature, previous.classPerksCatalog,
                        previous.specialSkills, previous.spells, previous.inventory,
                        previous.effectsV4, previous.effectiveStatsV4];
                    const newFields = [result.character, result.profile, result.pchk,
                        result.battle, result.battleRadar, result.classSkills, result.classBaseFeature, result.classPerksCatalog,
                        result.specialSkills, result.spells, result.inventory,
                        result.effectsV4, result.effectiveStatsV4];
                    if (JSON.stringify(oldFields) === JSON.stringify(newFields)) return previous;
                    return {
                        ...previous,
                        character: result.character,
                        profile: result.profile,
                        pchk: result.pchk,
                        battle: result.battle,
                        battleRadar: result.battleRadar,
                        classSkills: result.classSkills,
                        classBaseFeature: result.classBaseFeature,
                        classPerksCatalog: result.classPerksCatalog,
                        specialSkills: result.specialSkills,
                        spells: result.spells,
                        inventory: result.inventory,
                        effectsV4: result.effectsV4,
                        effectiveStatsV4: result.effectiveStatsV4,
                        updatedAt: result.updatedAt || previous.updatedAt,
                    }; // Deliberately preserve money, health, mana, level, XP, upgrade points.
                });
            } catch (_) {
                // Transient error: keep the last known good character details.
            } finally {
                busy = false;
            }
        };
        const timer = window.setInterval(() => { void refreshDetails(); }, 90_000);
        window.addEventListener('focus', refreshDetails);
        document.addEventListener('visibilitychange', refreshDetails);
        return () => {
            active = false;
            window.clearInterval(timer);
            window.removeEventListener('focus', refreshDetails);
            document.removeEventListener('visibilitychange', refreshDetails);
        };
    }, [characterId, adminView, view]);

    /* =========================
       ИВЕНТЫ
       ========================= */

    if (
        view ===
        'events'
    ) {
        return (
            <PlayerEvents
                onOpenInventory={() => { setCabinetTab('inventory'); setView('cabinet'); }}
                onBack={
                    () =>
                        setView(
                            'cabinet'
                        )
                }

                characterId={
                    characterId
                }

                adminView={
                    adminView
                }
            />
        );
    }


    /* =========================
       РОДОСЛОВНАЯ
       ========================= */

    if (
        view ===
        'family'
    ) {
        return (
            <CharacterFamilyTree
                characterId={
                    characterId
                }

                adminView={
                    adminView
                }

                themeClass={
                    characterThemeClass
                }

                onBack={
                    () =>
                        setView(
                            'cabinet'
                        )
                }
            />
        );
    }


    /* =========================
       ЗАГРУЗКА
       ========================= */

    if (
        loading
    ) {
        return (
            <main
                className={
                    `nero-cabinet nero-modern nero-state-screen ${characterThemeClass}`
                }
            >

                <div className="nero-loading-symbol">
                    ✦
                </div>

                <h2>
                    Получаем личное дело мага...
                </h2>

                <p>
                    Синхронизация с реестром ГосМАГ-услуг
                </p>

            </main>
        );
    }


    /* =========================
       ОШИБКА
       ========================= */

    if (
        error ||
        !data
    ) {
        return (
            <main
                className={
                    `nero-cabinet nero-modern nero-state-screen ${characterThemeClass}`
                }
            >

                <h1>
                    Не удалось открыть личное дело
                </h1>

                <p>
                    {error}
                </p>

                <button
                    className="nero-button"

                    onClick={
                        onBack
                    }
                >
                    ← Назад
                </button>

            </main>
        );
    }


    const profile =
        data.profile ?? {
            height: '',
            weight: '',
            age: '',
            build: '',
            history: '',
        };

    const classSkills =
        data.classSkills ??
        [];

    const specialSkills =
        data.specialSkills ??
        [];

    const v4Sources = data.effectsV4?.sources.filter((s) => !s.archived) ?? null;
    const v4Stats = data.effectiveStatsV4?.stats;
    const v4Battle = v4Stats ? { ...data.battle,
        attack:v4Stats.attack, defense:v4Stats.defense, healing:v4Stats.healing,
        buff:v4Stats.buff, debuff:v4Stats.debuff, potions:v4Stats.potions,
        summon:v4Stats.summon, movement:v4Stats.movement,
        speedModifier:v4Stats.speedModifier, physical:v4Stats.physical, other:v4Stats.other,
    } : data.battle;

    const spells =
        data.spells ??
        [];

    const invalidSpells =
        spells.filter(
            spell =>
                spell.valid === false
        );

    const pchk:
        PchkData =
        data.pchk ?? {

            protection: {
                current: 0,
                max: 100,
                percent: 0,
            },

            senses: {
                current: 0,
                max: 200,
                percent: 0,
            },

            control: {
                current: 0,
                max: 500,
                percent: 0,
            },
        };

    const inventory:
        InventoryData =
        data.inventory ?? {

            equipment: {
                headNeck: [],
                torso: [],
                shouldersArms: [],
                belt: [],
                back: [],
                legsShoes: [],
            },

            storage: {
                potions: [],
                amulets: [],
                securities: [],
                miscellaneous: [],
            },
        };


    /*
      HP и мана в личном кабинете должны быть ЖИВЫМИ.

      Центральный Apps Script отдаёт живые значения,
      рассчитанные из тех же процентов, которые двигают
      HP/MP-колбы в Google:
      health.current <- I17 * J17
      health.max     <- I17
      mana.current   <- I18 * J18
      mana.max       <- I18

      Поэтому здесь больше не подменяем current на max.
      Любое изменение HP/MP в Google будет видно на сайте
      после следующего чтения данных персонажа.
    */

    const cabinetFast = fastCore?.characterId === characterId ? fastCore : null;
    const cabinetName = cabinetFast?.name ?? data.character.name;
    const cabinetLevel = cabinetFast?.level ?? data.level;
    const cabinetLive = liveHpMp?.characterId === characterId ? liveHpMp : null;
    const cabinetHealthStat = cabinetLive?.health ?? data.health;
    const cabinetManaStat = cabinetLive?.mana ?? data.mana;


    const cabinetHealth =
        Math.max(
            0,
            Number(
                cabinetHealthStat.current
            ) || 0
        );

    const cabinetMana =
        Math.max(
            0,
            Number(
                cabinetManaStat.current
            ) || 0
        );

    const hpPercent =
        cabinetHealthStat.max >
            0
            ? Math.max(
                0,
                Math.min(
                    100,
                    (
                        cabinetHealth /
                        cabinetHealthStat.max
                    ) * 100
                )
            )
            : 0;

    const manaPercent =
        cabinetManaStat.max >
            0
            ? Math.max(
                0,
                Math.min(
                    100,
                    (
                        cabinetMana /
                        cabinetManaStat.max
                    ) * 100
                )
            )
            : 0;

    const projectedSkills = projectCabinetSkills(classSkills, cabinetLevel.current, cabinetLevel.progress);
    const unlockedCount = projectedSkills.filter(skill => skill.unlocked).length;
    const nextSkill = projectedSkills.find(skill => !skill.unlocked);
    const radar = projectCabinetRadar(data.battleRadar ?? [], v4Stats, cabinetHealthStat.max, cabinetManaStat.max);
    const catalogClass = resolveCabinetClass(data.character.className, CLASSES);
    const classLabel = catalogClass?.name || data.character.className.replace(/^[^\p{L}\p{N}]+/u, '').trim() || 'Класс не указан';
    const classIcon = catalogClass?.image || (catalogClass ? `/class-icons/${catalogClass.id}.png` : '');
    const classIdentity = <span className="sira-class-identity">{classIcon ? <img src={classIcon} alt="" onError={event => {event.currentTarget.hidden = true;}}/> : null}<span>{classLabel}</span></span>;
    const race = data.effectsV4?.race || (data.effectsV4 ? 'Человек' : '');
    const visibleSources = (v4Sources ?? []).filter(source => adminView || source.enabled);
    const raceSources = visibleSources.filter(source => source.kind === 'race');
    const features = visibleSources.filter(source => source.kind !== 'race');
    const baseStatFromRadar = (label: string) => radar.find(point => point.label === label)?.actual;
    const statValues: Partial<StatsV4> = {
        ...v4Battle,
        strength: baseStatFromRadar('Физ. сила'), speed: baseStatFromRadar('Скорость'),
        ...v4Stats,
        hp: cabinetHealthStat.max, mp: cabinetManaStat.max,
    };
    const resourceMismatch = v4Stats && (Math.abs(v4Stats.hp - cabinetHealthStat.max) > .01 || Math.abs(v4Stats.mp - cabinetManaStat.max) > .01);
    const renderSource = (source: NonNullable<typeof v4Sources>[number]) => (
        <article className="nero-skill-card sira-source-card" key={source.id}>
            <div className="nero-skill-top">
                <span>{source.kind === 'race' ? 'Расовые свойства' : ({book:'Особенность книги',rp:'Ролевая особенность',curse:'Проклятие',blessing:'Благословение'} as Record<string,string>)[source.origin] || 'Особенность'}</span>
                {adminView && !source.enabled ? <span>Отключено</span> : null}
            </div>
            {source.kind !== 'race' || source.name !== race ? <h3>{source.name}</h3> : null}
            {source.description ? <p>{source.description}</p> : null}
            {source.effects.length ? <ul className="nero-v4-effects-list">
                {source.effects.map(effect => <li key={effect.id}>
                    {effectsV4Text(effect)}{effect.kind === 'ability' && effect.trigger !== 'always' ? (effect.trigger === 'battle' ? ' · только в бою' : ' · условно') : ''}
                    {effect.description ? ` — ${effect.description}` : ''}
                </li>)}
            </ul> : null}
        </article>
    );

    return (
        <main className={`nero-cabinet nero-modern sira-cabinet-v44 ${characterThemeClass}`}>
            <div className="nero-toolbar sira-cabinet-toolbar">
                <button type="button" className="nero-button nero-button-back" onClick={onBack}>
                    <span aria-hidden>←</span> {adminView ? 'К персонажам' : 'В каталог'}
                </button>
                <button type="button" className="nero-button" onClick={() => setView('family')}>🌳 Родословная</button>
                <button type="button" className="nero-button" onClick={() => setView('events')}>✦ Ивенты</button>
                {adminView ? <span className="sira-admin-label">Режим администратора</span> : null}
            </div>
            <section className="nero-hero sira-cabinet-hero">
                <CharacterPortrait characterId={characterId} name={cabinetName} portrait={data.character.portrait}/>
                <div className="nero-identity">
                    <h1>{cabinetName}</h1>
                    <div className="nero-tags">
                        {race ? <span>{race}</span> : null}
                        <span className="sira-class-tag">{classIdentity}</span>
                        {data.character.magicType ? <span>✦ {data.character.magicType}</span> : null}
                    </div>
                    <p className="sira-character-affiliation">{[data.character.squad,data.character.rank].filter(Boolean).join(' · ')}</p>
                    <p className="nero-player">Игрок: {data.character.player || '—'}</p>
                </div>
                <div className="nero-level-card"><span>Уровень</span><strong>{cabinetLevel.current}</strong></div>
            </section>
            <nav className="sira-cabinet-tabs" aria-label="Разделы личного кабинета">
                {cabinetTabs.map(([key,label]) => <button key={key} type="button"
                    className="nero-button sira-cabinet-tab" aria-current={cabinetTab === key ? 'page' : undefined}
                    onClick={() => setCabinetTab(key)}>{label}</button>)}
            </nav>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'overview'}>
                <section className="nero-metrics-grid">
                    {[
                        {label:'❤️ Здоровье',value:`${formatNumber(cabinetHealth)} / ${formatNumber(cabinetHealthStat.max)}`,percent:hpPercent,kind:'hp'},
                        {label:'◆ Мана',value:`${formatNumber(cabinetMana)} / ${formatNumber(cabinetManaStat.max)}`,percent:manaPercent,kind:'mana'},
                        {label:'✦ Опыт',value:formatNumber(cabinetLevel.experience,0),percent:cabinetLevel.progress,kind:'exp'},
                        {label:'★ Баллы прокачки',value:formatNumber(cabinetFast?.upgradePoints ?? data.upgradePoints,0),percent:null,kind:'exp'},
                    ].map(metric => <article key={metric.label} className={`nero-metric-card nero-metric-${metric.kind}`}>
                        <div className="nero-metric-top"><span>{metric.label}</span><strong>{metric.value}</strong></div>
                        {metric.percent !== null ? <><div className="nero-progress-track" role="progressbar" aria-label={metric.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(100,metric.percent))}>
                            <div className={`nero-progress-fill nero-progress-${metric.kind}`} style={{width:`${Math.max(0,Math.min(100,metric.percent))}%`}}/>
                        </div><small>{formatNumber(metric.percent,2)}%</small></> : null}
                    </article>)}
                </section>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="О персонаже"/>
                    <div className="nero-profile-grid">
                        { [['Рост',profile.height],['Вес',profile.weight],['Возраст',profile.age],['Телосложение',profile.build]].map(([label,value]) => <div key={label} className="nero-profile-cell"><span>{label}</span><strong>{value || '—'}</strong></div>) }
                    </div>
                    {profile.history ? <details className="sira-cabinet-details"><summary>История персонажа</summary><div className="nero-history">{profile.history}</div></details> : null}
                </section>
                {!adminView ? <ExamRegistrationCard level={cabinetLevel.current} rank={data.character.rank} onOpenEvents={() => setView('events')}/> : null}
                {adminView && resourceMismatch ? <p className="nero-spell-warning">Максимумы HP/MP в актуальном состоянии отличаются от расчётного снимка. Необходимо проверить синхронизацию.</p> : null}
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'stats'}>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Боевые характеристики"/>
                    <div className="nero-battle-layout sira-battle-layout">
                        <BattleRadar points={radar}/>
                        <div className="nero-battle-grid sira-stat-grid">
                            {EFFECT_STATS_V4.filter(([key]) => key !== 'hp' && key !== 'mp').map(([key,label]) =>
                                typeof statValues[key] === 'number' && Number.isFinite(statValues[key])
                                    ? <BattleCard key={key} icon="" label={label} value={statValues[key] as number}/>
                                    : <div key={key} className="nero-battle-card"><div className="nero-battle-label">{label}</div><strong>—</strong></div>)}
                        </div>
                    </div>
                    {adminView && data.effectiveStatsV4 ? <details className="sira-cabinet-details"><summary>Расчёт характеристик (администратор)</summary>
                        <div className="sira-stat-breakdown">
                            {EFFECT_STATS_V4.map(([key,label]) => {
                                const info = data.effectiveStatsV4?.breakdown?.[key];
                                return info ? <div key={key}><span>{label}</span><strong>{formatNumber(info.total)}</strong><small>База {formatNumber(info.base)} · {info.flat >= 0 ? '+' : ''}{formatNumber(info.flat)} · {info.percent >= 0 ? '+' : ''}{formatNumber(info.percent)}%</small></div> : null;
                            })}
                        </div>
                    </details> : null}
                </section>
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'pchk'}>
                <section className="nero-panel sira-pchk-panel">
                    <SectionTitle eyebrow="" title="Покров · Чувство · Контроль"/>
                    <PchkTriangle data={pchk}/>
                </section>
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'class'}>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title={classIdentity} meta={`Открыто ${unlockedCount} из ${projectedSkills.length}`}/>
                    {data.classBaseFeature?.name ? <article className="nero-skill-card sira-base-feature">
                        <div className="nero-skill-top"><span>Базовая особенность</span><span className="nero-status-good">Доступна</span></div>
                        <h3>{data.classBaseFeature.name}</h3><p>{data.classBaseFeature.description}</p>
                    </article> : null}
                    {adminView && data.classPerksCatalog?.ready === false ? <p className="nero-spell-warning">Каталог класса недоступен. Отображаются сохранённые личные навыки.</p> : null}
                    <div className="sira-skill-list">
                        {projectedSkills.map(skill => <details className={`nero-skill-card sira-skill-detail ${skill.unlocked ? '' : 'sira-skill-locked'}`} key={skill.unlockLevel}>
                            <summary><span className="sira-unlock-level">Ур. {skill.unlockLevel}</span><strong>{skill.name}</strong><span className="sira-skill-state">{skill.unlocked ? '✓ Открыто' : skill === nextSkill ? `${formatNumber(skill.progress)}%` : 'Закрыто'}</span></summary>
                            <p>{skill.description || 'Описание не указано.'}</p>
                        </details>)}
                        {!projectedSkills.length ? <div className="nero-empty">Навыки не найдены.</div> : null}
                    </div>
                </section>
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'heritage'}>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Раса и особенности"/>
                    {data.effectsV4 ? <>
                        <h3 className="sira-subhead">{race}</h3>
                        {raceSources.length ? raceSources.map(renderSource) : <p className="sira-muted">Расовые способности не указаны.</p>}
                        <h3 className="sira-subhead">Индивидуальные особенности</h3>
                        {features.length ? <div className="nero-skill-grid">{features.map(renderSource)}</div> : <p className="sira-muted">Нет индивидуальных особенностей.</p>}
                    </> : specialSkills.length ? <div className="nero-skill-grid">{specialSkills.map((skill,index) => <article className="nero-skill-card" key={`${skill.name}-${index}`}><h3>{skill.name}</h3><p>{skill.description}</p></article>)}</div> : <p className="sira-muted">Особых навыков нет.</p>}
                </section>
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'grimoire'}>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Гримуар" meta={spells.length}/>
                    <div className="sira-grimoire-switch" role="group" aria-label="Раздел гримуара">
                        <button type="button" className="sira-summon-control" aria-pressed={grimoireTab === 'spells'} onClick={() => setGrimoireTab('spells')}>Заклинания · {spells.length}</button>
                        <button type="button" className="sira-summon-control" aria-pressed={grimoireTab === 'summons'} onClick={() => setGrimoireTab('summons')}>Призывы · {spells.filter(s => s.form === 'Призыв').length}</button>
                    </div>
                    {grimoireTab === 'summons' ? <SummonCollection key={characterId} spells={spells}/> : <>
                    {adminView && invalidSpells.length > 0 ? <div className="nero-spell-warning"><strong>Проверка заклинаний</strong><span>Требуют уточнения параметров: {invalidSpells.length}.</span></div> : null}
                    <div className="sira-skill-list">
                        {spells.map((spell,index) => {
                            const canonical = Number(spell.schemaVersion) === SPELL_SCHEMA_VERSION && Boolean(spell.powerType && spell.form && spell.target && spell.durationMode);
                            return <details key={`${spell.name}-${index}`} className={`nero-skill-card sira-skill-detail nero-spell-card-modern ${adminView && spell.valid === false ? 'needs-fix' : ''}`}>
                                <summary><strong>{spell.name}</strong>{canonical ? <span className="sira-skill-state">{spell.form === 'Призыв' ? `Призыв · ${spell.powerType}` : spell.powerType}</span> : null}</summary>
                                {canonical ? <div className="nero-spell-meta"><span>{spell.powerType}</span>{spellSpatialLabels(spell as CanonicalSpell).map(label => <span key={label}>{label}</span>)}<span>{spellDurationLabel(spell as CanonicalSpell)}</span></div> : null}
                                <p>{(spell.form === 'Призыв' ? visibleSpellEffect(spell) : spell.description || spell.effect) || 'Описание не указано.'}</p>
                                <SummonProfiles spell={spell}/>
                                {canonical ? <small className="nero-spell-calculation">{spellCalculationLabel(spell as CanonicalSpell)} · мана по классу</small> : null}
                                {adminView && spell.valid === false && Array.isArray(spell.issues) && spell.issues.length ? <div className="nero-spell-issues">{spell.issues.map(issue => <span key={`${issue.field}-${issue.message}`}>{issue.message}</span>)}</div> : null}
                            </details>;
                        })}
                        {!spells.length ? <div className="nero-empty">Заклинания не найдены.</div> : null}
                    </div>
                    </>}
                </section>
                {!adminView ? <PlayerSpellDevelopment characterId={characterId} className={data.character.className} spells={spells}
                    initialUpgradePoints={cabinetFast?.upgradePoints ?? data.upgradePoints} onRefreshCabinet={() => setRefreshVersion(current => current+1)}/> : null}
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'inventory'}>
                {!adminView && cabinetTab === 'inventory' ? <InventoryArtifactPurchases key={characterId} characterId={characterId}/> : null}
                {characterId === 'lotta-farren' && cabinetTab === 'inventory' ? <LottaEquipmentPilot key={characterId} inventory={inventory}/> : cabinetTab === 'inventory' ? <C9PlayerInventory key={characterId} owner={characterId}>{hidden=><>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Экипировка"/>
                    <div className="nero-inventory-grid">
                        <InventoryCategory icon="🎩" title="Голова и шея" items={inventory.equipment.headNeck.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="👕" title="Торс" items={inventory.equipment.torso.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="🧤" title="Плечи и руки" items={inventory.equipment.shouldersArms.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="🪢" title="Пояс" items={inventory.equipment.belt.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="🧥" title="Спина" items={inventory.equipment.back.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="🥾" title="Ноги и обувь" items={inventory.equipment.legsShoes.filter(x=>!hidden.has(x))}/>
                    </div>
                </section>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Хранилище"/>
                    <div className="nero-inventory-grid nero-inventory-grid-4">
                        <InventoryCategory icon="🧪" title="Зелья" items={inventory.storage.potions}/>
                        <InventoryCategory icon="📿" title="Амулеты" items={inventory.storage.amulets.filter(x=>!hidden.has(x))}/>
                        <InventoryCategory icon="📜" title="Ценные бумаги" items={inventory.storage.securities}/>
                        <InventoryCategory icon="🎒" title="Всякая всячина" items={inventory.storage.miscellaneous}/>
                    </div>
                </section></>}</C9PlayerInventory> : null}
            </div>

            <div className="sira-cabinet-content" hidden={cabinetTab !== 'finance'}>
                <section className="nero-panel">
                    <SectionTitle eyebrow="" title="Финансы"/>
                    <div className="nero-money-grid">
                        <MoneyCard label="💰 Текущие юли" value={data.money.juli}/>
                        <MoneyCard label="🪙 Зарплата" value={data.money.salary}/>
                        <MoneyCard label="📈 Доп. доход" value={data.money.extraIncome} prefix="+"/>
                        <MoneyCard label="📉 Доп. расходы" value={data.money.extraExpenses} prefix="−"/>
                        <MoneyCard label="⚖️ Баланс" value={data.money.balance} prefix={data.money.balance > 0 ? '+' : ''}/>
                        <MoneyCard label="🏦 Накопления" value={data.money.savings}/>
                    </div>
                </section>
            </div>
        </main>
    );
}
