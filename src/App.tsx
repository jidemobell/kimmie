import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  PenLine,
  RefreshCw,
  Route,
  Settings,
  Sprout,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type { MemberId, Session, SpaceState } from '../shared/types';
import { MEMBER_IDS } from '../shared/types';
import api, {
  ApiError,
  clearCachedState,
  clearSession,
  loadCachedState,
  loadSession,
  saveCachedState,
  saveSession,
  tokenFor,
} from './lib/api';
import { useInstallPrompt } from './lib/install';
import { clearResumeFromLocation, parseResumeLink, readResumeFromLocation } from './lib/deviceLink';
import { Avatar, BrandMark } from './components/Brand';
import { EvidenceScreen } from './components/EvidenceScreen';
import { Home } from './components/Home';
import { InAppHint } from './components/InAppHint';
import { InviteModal } from './components/InviteModal';
import { InstallHint } from './components/InstallHint';
import { JourneyScreen } from './components/JourneyScreen';
import { Onboarding } from './components/Onboarding';
import { SettingsModal } from './components/SettingsModal';
import { SignatureScreen } from './components/SignatureScreen';

type View = 'home' | 'journey' | 'evidence' | 'signatures';

const VIEWS: View[] = ['home', 'journey', 'evidence', 'signatures'];

const NAV_ITEMS = [
  {
    id: 'home' as const,
    label: 'Our day',
    mobileLabel: 'Home',
    hint: 'Clocks, overlap & active plan',
    icon: Sun,
  },
  {
    id: 'journey' as const,
    label: 'The Hug List',
    mobileLabel: 'Hug List',
    hint: 'Plans & duration counter',
    icon: Route,
  },
  {
    id: 'evidence' as const,
    label: 'Evidence Garden',
    mobileLabel: 'Garden',
    hint: 'Our paper trail',
    icon: Sprout,
  },
  {
    id: 'signatures' as const,
    label: 'Our signatures',
    mobileLabel: 'Sign',
    hint: 'Handwritten ink for paperwork',
    icon: PenLine,
  },
];

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

function readViewFromHash(): View {
  const raw = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return (VIEWS as string[]).includes(raw) ? (raw as View) : 'home';
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [activeMember, setActiveMember] = useState<MemberId>('dublin');
  const [state, setState] = useState<SpaceState | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [view, setView] = useState<View>(() => readViewFromHash());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  const lastMutationAt = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const { canInstall, installed, iosSafari, inAppBrowser, promptInstall } = useInstallPrompt();
  const [hintDismissed, setHintDismissed] = useState(
    () => localStorage.getItem('kimmie-ios-install-hint-dismissed') === '1',
  );
  const showInstallHint = iosSafari && !installed && !hintDismissed;
  const showInAppHint = inAppBrowser && !installed && !hintDismissed;

  const dismissInstallHint = () => {
    setHintDismissed(true);
    try {
      localStorage.setItem('kimmie-ios-install-hint-dismissed', '1');
    } catch {
      // Private mode can block localStorage; the hint simply reappears next time.
    }
  };

  const browserHint = showInAppHint ? (
    <InAppHint onDismiss={dismissInstallHint} />
  ) : showInstallHint ? (
    <InstallHint onDismiss={dismissInstallHint} />
  ) : null;

  useEffect(() => {
    const announce = (message: string, tone: 'success' | 'error' = 'success') => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
      setToast({ id: Date.now(), message, tone });
      toastTimer.current = window.setTimeout(() => setToast(null), tone === 'error' ? 5200 : 3800);
    };

    // A private device link (#resume=<member>.<token>) opens this space on another browser.
    const resumeRaw = readResumeFromLocation();
    if (resumeRaw) {
      clearResumeFromLocation();
      const resume = parseResumeLink(resumeRaw);
      if (resume) {
        setLoading(true);
        api
          .getState(resume.token)
          .then((nextState) => {
            const nextSession: Session = { member: resume.member, token: resume.token, isDemo: false };
            saveSession(nextSession);
            saveCachedState(nextState);
            lastMutationAt.current = Date.now();
            setSession(nextSession);
            setActiveMember(resume.member);
            setState(nextState);
            setIsOffline(false);
            setLoading(false);
            setSessionReady(true);
            announce(`This device is now linked to your space as ${nextState.members[resume.member].name}.`);
          })
          .catch((caught: unknown) => {
            setLoading(false);
            setSessionReady(true);
            announce(
              caught instanceof ApiError && caught.status === 401
                ? 'That device link is out of date. Copy a fresh link from Settings on your other device.'
                : 'Could not link this device. Check your connection and try again.',
              'error',
            );
          });
        return;
      }
    }

    const stored = loadSession();
    if (stored) {
      setSession(stored);
      setActiveMember(stored.member);
      setLoading(true);
    }
    setSessionReady(true);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    const onHashChange = () => {
      setView(readViewFromHash());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  const applyState = useCallback((nextState: SpaceState) => {
    lastMutationAt.current = Date.now();
    setState(nextState);
    saveCachedState(nextState);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setReloadTick((tick) => tick + 1);
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const activeToken = useMemo(
    () => (session ? tokenFor(session, activeMember) : ''),
    [session, activeMember],
  );

  useEffect(() => {
    if (!session) {
      setState(null);
      setLoading(false);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const token = tokenFor(session, activeMember);
    api
      .getState(token)
      .then((nextState) => {
        if (cancelled) {
          return;
        }
        setState(nextState);
        saveCachedState(nextState);
        setIsOffline(false);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        if (caught instanceof ApiError && caught.status === 401) {
          clearSession();
          clearCachedState();
          setSession(null);
          setState(null);
          setLoading(false);
          notify('That session has expired. Rejoin with your invite code.', 'error');
          return;
        }
        if (caught instanceof ApiError && caught.status === 0) {
          const cached = loadCachedState();
          if (cached) {
            setState(cached);
            setIsOffline(true);
            setLoading(false);
            return;
          }
        }
        setLoadError(caught instanceof ApiError ? caught.message : 'Could not open your space.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `state` is intentionally omitted: loading a token should not refetch when a poll updates it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, activeMember, reloadTick, notify]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      if (Date.now() - lastMutationAt.current < 6000) {
        return;
      }
      const token = tokenFor(session, activeMember);
      api
        .getState(token)
        .then((nextState) => {
          if (Date.now() - lastMutationAt.current >= 6000) {
            setState(nextState);
            saveCachedState(nextState);
            setIsOffline(false);
          }
        })
        .catch((caught: unknown) => {
          if (caught instanceof ApiError && caught.status === 0) {
            setIsOffline(true);
          }
        });
    }, 20_000);
    return () => window.clearInterval(id);
  }, [session, activeMember]);

  const navigate = useCallback((nextView: View) => {
    setView(nextView);
    if (window.location.hash !== `#${nextView}`) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${nextView}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleEnter = (nextSession: Session, initialState: SpaceState) => {
    saveSession(nextSession);
    saveCachedState(initialState);
    lastMutationAt.current = Date.now();
    setSession(nextSession);
    setActiveMember(nextSession.member);
    setState(initialState);
    setIsOffline(false);
    setLoading(false);
    setLoadError(null);
    setView(readViewFromHash());
  };

  const handleSwitchMember = (member: MemberId) => {
    if (!session?.isDemo || member === activeMember) {
      return;
    }
    const token = session.demoTokens?.[member];
    if (!token) {
      return;
    }
    const nextSession: Session = { ...session, member, token };
    saveSession(nextSession);
    setSession(nextSession);
    setActiveMember(member);
    setSettingsOpen(false);
  };

  const handleLeaveDevice = () => {
    clearSession();
    clearCachedState();
    setSession(null);
    setState(null);
    setSettingsOpen(false);
    setInviteOpen(false);
    setActiveMember('dublin');
    navigate('home');
    window.history.replaceState(null, '', window.location.pathname);
  };

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      notify('Kimmie is on your home screen.');
    } else if (outcome === 'unavailable') {
      notify('Use your browser’s Share or menu to add Kimmie to your home screen.');
    }
  };

  const handleRetry = () => {
    setLoadError(null);
    setReloadTick((tick) => tick + 1);
  };

  if (!sessionReady) {
    return (
      <div className="app-gate">
        <span className="brand-badge brand-badge--dark">
          <BrandMark size={44} />
        </span>
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <Onboarding onEnter={handleEnter} installHint={browserHint} />
        {toast ? (
          <div className={`toast ${toast.tone === 'error' ? 'toast--error' : ''}`} role="status">
            {toast.message}
          </div>
        ) : null}
      </>
    );
  }

  if (loading && !state) {
    return (
      <div className="app-gate">
        <div className="gate-card">
          <span className="brand-badge brand-badge--dark">
            <BrandMark size={50} />
          </span>
          <div className="eyebrow eyebrow--gold">KIMMIE</div>
          <h1>Opening your little corner…</h1>
          <div className="gate-loader" aria-hidden="true">
            <span />
          </div>
        </div>
      </div>
    );
  }

  if (loadError && !state) {
    return (
      <div className="app-gate">
        <div className="gate-card gate-card--error">
          <span className="brand-badge brand-badge--dark">
            <BrandMark size={50} />
          </span>
          <div className="eyebrow eyebrow--gold">COULD NOT OPEN YOUR SPACE</div>
          <h1>{loadError}</h1>
          <p>The server may have restarted or your connection dropped. Your space is safe.</p>
          <div className="gate-actions">
            <button type="button" className="btn btn--light" onClick={handleRetry}>
              Try again
            </button>
            <button type="button" className="btn btn--ghost-dark" onClick={handleLeaveDevice}>
              Start over on this device
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!state) {
    return null;
  }

  const me = state.members[activeMember];
  const partnerId: MemberId = activeMember === 'dublin' ? 'hongKong' : 'dublin';
  const partner = state.members[partnerId];
  const joinedBoth = state.joinedMembers.length >= 2;

  const renderPage = () => {
    switch (view) {
      case 'journey':
        return (
          <JourneyScreen
            state={state}
            now={now}
            activeMember={activeMember}
            token={activeToken}
            onState={applyState}
            onNotify={notify}
          />
        );
      case 'evidence':
        return (
          <EvidenceScreen
            state={state}
            now={now}
            activeMember={activeMember}
            token={activeToken}
            onState={applyState}
            onNotify={notify}
          />
        );
      case 'signatures':
        return (
          <SignatureScreen
            state={state}
            activeMember={activeMember}
            token={activeToken}
            onState={applyState}
            onNotify={notify}
          />
        );
      case 'home':
      default:
        return (
          <Home
            state={state}
            now={now}
            activeMember={activeMember}
            token={activeToken}
            onState={applyState}
            onNavigate={navigate}
            onNotify={notify}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenInvite={() => setInviteOpen(true)}
          />
        );
    }
  };

  return (
    <div className="app">
      <div className="app-bg" aria-hidden="true" />
      <div className="app-shell">
        <aside className="sidebar">
          <button
            type="button"
            className="brand-button"
            onClick={() => navigate('home')}
            aria-label="Kimmie — go to Our day"
          >
            <span className="brand-badge brand-badge--dark">
              <BrandMark size={38} />
            </span>
            <span className="brand-text">
              <span className="brand-name">Kimmie</span>
              <span className="brand-tag">the long way home</span>
            </span>
          </button>

          <nav className="side-nav" aria-label="Main navigation">
            {NAV_ITEMS.map(({ id, label, hint, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`nav-btn ${view === id ? 'is-active' : ''}`}
                onClick={() => navigate(id)}
                aria-current={view === id ? 'page' : undefined}
              >
                <span className="nav-icon">
                  <Icon size={18} />
                </span>
                <span className="nav-copy">
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </nav>

          <div className="sidebar-spacer" />

          {state.isDemo ? (
            <div className="demo-box">
              <div className="eyebrow eyebrow--gold">PREVIEWING AS</div>
              <div className="demo-switch" role="group" aria-label="Preview as which person">
                {MEMBER_IDS.map((id) => {
                  const profile = state.members[id];
                  const isActive = activeMember === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`demo-switch-btn ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSwitchMember(id)}
                      aria-pressed={isActive}
                    >
                      <Avatar member={id} name={profile.name} size="sm" />
                      <span>{profile.name}</span>
                    </button>
                  );
                })}
              </div>
              <span className="demo-box-note">Sample space — switch freely.</span>
            </div>
          ) : (
            <div className="sidebar-privacy">
              <Lock size={13} />
              <span>Private space · invite only</span>
            </div>
          )}

          <button
            type="button"
            className="profile-button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
          >
            <Avatar member={activeMember} name={me.name} size="md" />
            <span className="profile-copy">
              <strong>{me.name}</strong>
              <span>{me.city}</span>
            </span>
            <Settings size={17} />
          </button>
        </aside>

        <div className="main-column">
          <header className="mobile-topbar">
            <button
              type="button"
              className="mobile-brand"
              onClick={() => navigate('home')}
              aria-label="Kimmie — go to Our day"
            >
              <span className="brand-badge brand-badge--dark">
                <BrandMark size={32} />
              </span>
              <span className="brand-name">Kimmie</span>
            </button>
            <div className="mobile-top-actions">
              {state.isDemo ? (
                <button
                  type="button"
                  className="demo-pill"
                  onClick={() =>
                    handleSwitchMember(activeMember === 'dublin' ? 'hongKong' : 'dublin')
                  }
                  aria-label={`Previewing as ${me.name}. Switch to ${partner.name}`}
                >
                  <Avatar member={activeMember} name={me.name} size="sm" />
                  <span>as {me.name}</span>
                  <RefreshCw size={12} />
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn mobile-settings"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open settings"
              >
                <Settings size={18} />
              </button>
            </div>
          </header>

          <main className="main-content" id="main">
            {browserHint}
            {isOffline ? (
              <div className="offline-banner" role="status" aria-live="polite">
                <WifiOff size={15} />
                <span>
                  You’re offline. Showing the last synced snapshot — reconnect to make changes.
                </span>
              </div>
            ) : null}
            <div key={`${view}-${activeMember}-${state.spaceId}`} className="view-wrap">
              {renderPage()}
            </div>
          </main>

          <nav className="mobile-nav" aria-label="Main navigation">
            {NAV_ITEMS.map(({ id, mobileLabel, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`mobile-nav-btn ${view === id ? 'is-active' : ''}`}
                onClick={() => navigate(id)}
                aria-current={view === id ? 'page' : undefined}
              >
                <Icon size={20} />
                <span>{mobileLabel}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        state={state}
        activeToken={activeToken}
        activeMember={activeMember}
        onState={applyState}
        onNotify={notify}
        onOpenInvite={() => {
          setSettingsOpen(false);
          setInviteOpen(true);
        }}
        onLeaveDevice={handleLeaveDevice}
        canInstall={canInstall}
        installed={installed}
        onInstall={handleInstall}
      />

      <InviteModal
        open={inviteOpen && !state.isDemo}
        onClose={() => setInviteOpen(false)}
        inviteCode={state.inviteCode}
        partnerName={partner.name}
        joinedBoth={joinedBoth}
        onNotify={notify}
      />

      {toast ? (
        <div
          key={toast.id}
          className={`toast ${toast.tone === 'error' ? 'toast--error' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span className="toast-dot" aria-hidden="true" />
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
