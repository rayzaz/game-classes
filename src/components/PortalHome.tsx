import React from 'react';

import type { LoginUser } from './Portal';
import WorldCalendarBadge from './WorldCalendarBadge';
import PushNotificationsCard from './PushNotificationsCard';

import './portal-home.css';
import './portal-finance-v49.css';


type Props = {
  user: LoginUser | null;
  sessionChecked: boolean;
  theme: 'light' | 'dark';

  onLogin: () => void;
  onLogout: () => void;
  onToggleTheme: () => void;

  onOpenCatalog: () => void;
  onOpenCharacter: () => void;
  onOpenEvents: () => void;
  onOpenRankings: () => void;
  onOpenNpcs: () => void;
  onOpenBank?: () => void;
  onOpenShop?: () => void;
  onOpenAdmin: () => void;
  onOpenEventer: () => void;
};


const iconPaths = {
  person: 'M20 21v-2a7 7 0 0 0-7-7h-2a7 7 0 0 0-7 7v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Z M7 3v4 M17 3v4 M3 10h18 M7 14h2 M12 14h2 M7 17h2',
  trophy: 'M7 3h10v7a5 5 0 0 1-10 0V3Z M7 5H3v2a4 4 0 0 0 4 4 M17 5h4v2a4 4 0 0 1-4 4 M12 15v5 M8 21h8',
  users: 'M16 21v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2 M9.5 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M17 5a4 4 0 0 1 0 7 M21 21v-2a5 5 0 0 0-3-4.6',
  book: 'M12 5C9 3 6 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Z M12 5v15',
  bank: 'M3 9 12 3l9 6H3Z M5 11v7 M10 11v7 M14 11v7 M19 11v7 M3 21h18',
  shop: 'M5 8h14l2 13H3L5 8Z M8 9V6a4 4 0 0 1 8 0v3',
  settings: 'M12 2 14 5l3-.2 1.2 3L21 10v4l-2.8 1.2-1.2 3-3-.2-2 3-2-3-3 .2-1.2-3L3 14v-4l2.8-1.2 1.2-3 3 .2 2-3Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
};

function HomeLink({icon, label, onClick}: {icon: keyof typeof iconPaths; label: string; onClick: () => void}) {
  return (
    <button type="button" className="home49-link" onClick={onClick}>
      <span className="home49-link-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[icon]} /></svg>
      </span>
      <strong>{label}</strong>
      <span className="home49-link-arrow" aria-hidden="true">↗</span>
    </button>
  );
}

export default function PortalHome({
  user,
  sessionChecked,
  theme,
  onLogin,
  onLogout,
  onToggleTheme,
  onOpenCatalog,
  onOpenCharacter,
  onOpenEvents,
  onOpenRankings,
  onOpenNpcs,
  onOpenBank,
  onOpenShop,
  onOpenAdmin,
  onOpenEventer,
}: Props) {
  const initial =
    (
      user?.displayName ||
      user?.login ||
      '?'
    )
      .trim()
      .charAt(0)
      .toUpperCase();

  const hasCharacter =
    Boolean(
      user?.characterId
        ?.trim()
    );

  return (
    <main
      className={
        `portal-home-shell portal-home-grouped${sessionChecked && user ? ' is-authenticated' : ''}`
      }
    >
      <div className="portal-home-ambient" aria-hidden>
        <span className="portal-home-orb portal-home-orb-a" />
        <span className="portal-home-orb portal-home-orb-b" />
        <span className="portal-home-grid" />
      </div>

      <header className="portal-home-header">
        <button
          type="button"
          className="portal-home-brand"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="На начало главной страницы"
        >
          <span className="portal-home-brand-mark">✦</span>
          <strong>ГосМАГ-услуги</strong>
        </button>

        <div className="portal-home-header-calendar">
          <WorldCalendarBadge />
        </div>

        <nav className="portal-home-nav" aria-label="Управление порталом">
          <button
            type="button"
            className="portal-home-theme-button"
            onClick={onToggleTheme}
            title="Сменить тему"
            aria-label="Сменить тему"
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>

          {sessionChecked && user ? (
            <>
              <button
                type="button"
                className="portal-home-user-chip"
                onClick={hasCharacter ? onOpenCharacter : user.role === 'admin' ? onOpenAdmin : undefined}
                disabled={!hasCharacter && user.role !== 'admin'}
                title="Открыть свой раздел"
              >
                <span className="portal-home-user-avatar">
                  {initial}
                </span>
                <strong>{user.displayName}</strong>
              </button>

              <button
                type="button"
                className="portal-home-logout"
                onClick={onLogout}
              >
                Выйти
              </button>
            </>
          ) : (
            <button
              type="button"
              className="portal-home-login-small"
              onClick={onLogin}
              disabled={!sessionChecked}
            >
              {sessionChecked ? 'Войти' : 'Загрузка…'}
            </button>
          )}
        </nav>
      </header>

      <section className="portal-home-hero">
        <div className="portal-home-hero-copy">
          {user ? (
            <>
              <h1>Государственные Магические Услуги</h1>
              <p>Добро пожаловать, {user.displayName}.</p>
            </>
          ) : (
            <>
              <h1>
                Игровой портал
                <span> вашего мира.</span>
              </h1>
              <p>
                Персонажи, события, классы и календарь мира.
              </p>

              <div className="portal-home-hero-actions">
                <button
                  type="button"
                  className="portal-home-primary"
                  onClick={onLogin}
                  disabled={!sessionChecked}
                >
                  Войти
                  <span aria-hidden>→</span>
                </button>

                <button
                  type="button"
                  className="portal-home-secondary"
                  onClick={onOpenCatalog}
                >
                  Каталог классов
                </button>
              </div>
            </>
          )}
        </div>

      </section>

      {sessionChecked && user ? (
        <section className="portal-home-dashboard" aria-label="Разделы аккаунта">
          {hasCharacter && (
            <section className="home49-group" aria-labelledby="home49-character">
              <h2 id="home49-character">Персонаж</h2>
              <div className="home49-group-grid">
                <HomeLink icon="person" label="Личный кабинет" onClick={onOpenCharacter} />
                <HomeLink icon="calendar" label="Ивенты" onClick={onOpenEvents} />
              </div>
            </section>
          )}
          <section className="home49-group" aria-labelledby="home49-world">
            <h2 id="home49-world">Игровой мир</h2>
            <div className="home49-group-grid home49-world-grid">
              <HomeLink icon="trophy" label="Рейтинг персонажей" onClick={onOpenRankings} />
              <HomeLink icon="users" label="НПС" onClick={onOpenNpcs} />
              <HomeLink icon="book" label="Каталог классов" onClick={onOpenCatalog} />
            </div>
          </section>
          {(onOpenBank || (user.role === 'admin' && onOpenShop)) && (
            <section className="home49-group home49-finances" aria-labelledby="home49-finances">
              <h2 id="home49-finances">Финансы</h2>
              <div className="home49-group-grid">
                {onOpenBank && <HomeLink icon="bank" label="Банк звёзд" onClick={onOpenBank} />}
                {user.role === 'admin' && onOpenShop && <HomeLink icon="shop" label="Магазин звёзд" onClick={onOpenShop} />}
              </div>
            </section>
          )}
          {(user.permissions?.canManageEvents || user.role === 'admin') && (
            <section className="home49-group home49-management" aria-labelledby="home49-management">
              <h2 id="home49-management">Управление</h2>
              <div className="home49-group-grid">
                {user.permissions?.canManageEvents && <HomeLink icon="calendar" label="Управление ивентами" onClick={onOpenEventer} />}
                {user.role === 'admin' && <HomeLink icon="settings" label="Админ-центр" onClick={onOpenAdmin} />}
              </div>
            </section>
          )}

          <PushNotificationsCard />
        </section>
      ) : null}
    </main>
  );
}
