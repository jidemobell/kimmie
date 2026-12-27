import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Lock,
  MapPin,
  Route,
  Sprout,
} from 'lucide-react';
import type { InviteInfo, MemberId, Session, SpaceState } from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { Avatar, BrandMark } from './Brand';

interface OnboardingProps {
  onEnter: (session: Session, state: SpaceState) => void;
  installHint?: ReactNode;
}

type Step = 'landing' | 'create' | 'join' | 'joinPick';

const PREVIEW_FEATURES = [
  {
    icon: CalendarDays,
    title: 'Our day',
    copy: 'Two clocks, your shared awake hours, Days to Hug, and the plan in focus.',
  },
  {
    icon: Route,
    title: 'The Hug List',
    copy: 'Plans with dates, one active plan pinned to Our day, and a live duration counter.',
  },
  {
    icon: Sprout,
    title: 'The Evidence Garden',
    copy: 'Visits, receipts and plans become a ready paper trail.',
  },
];

export function Onboarding({ onEnter, installHint }: OnboardingProps) {
  const inviteFromUrl = useMemo(() => {
    const code = new URLSearchParams(window.location.search).get('invite');
    return code ? code.trim().toUpperCase() : '';
  }, []);

  const [step, setStep] = useState<Step>(inviteFromUrl ? 'joinPick' : 'landing');
  const [member, setMember] = useState<MemberId>('dublin');
  const [inviteCode, setInviteCode] = useState(inviteFromUrl);
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [busy, setBusy] = useState<'create' | 'demo' | 'lookup' | 'join' | null>(
    inviteFromUrl ? 'lookup' : null,
  );
  const [error, setError] = useState('');

  useEffect(() => {
    if (!inviteFromUrl) {
      return;
    }
    let cancelled = false;
    const lookup = async () => {
      setBusy('lookup');
      setError('');
      try {
        const info = await api.getInvite(inviteFromUrl);
        if (cancelled) {
          return;
        }
        setInviteInfo(info);
        if (info.availableMembers.length === 1) {
          setMember(info.availableMembers[0]);
        }
        setStep('joinPick');
      } catch (caught) {
        if (cancelled) {
          return;
        }
        setError(caught instanceof ApiError ? caught.message : 'Could not look up that invite.');
        setStep('join');
      } finally {
        if (!cancelled) {
          setBusy(null);
        }
      }
    };
    void lookup();
    return () => {
      cancelled = true;
    };
  }, [inviteFromUrl]);

  const resetError = () => {
    if (error) {
      setError('');
    }
  };

  const handleCreate = async () => {
    resetError();
    setBusy('create');
    try {
      const result = await api.createSpace(member);
      onEnter({ member: result.member, token: result.token, isDemo: false }, result.state);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not create the space.');
      setBusy(null);
    }
  };

  const handleDemo = async () => {
    resetError();
    setBusy('demo');
    try {
      const result = await api.createDemo();
      onEnter(result.session, result.state);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not open the preview.');
      setBusy(null);
    }
  };

  const lookupInvite = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    setInviteCode(normalized);
    if (normalized.length < 4) {
      setError('Enter the 6-character invite code from your partner.');
      return;
    }
    setBusy('lookup');
    setError('');
    try {
      const info = await api.getInvite(normalized);
      setInviteInfo(info);
      if (info.availableMembers.length === 1) {
        setMember(info.availableMembers[0]);
      }
      setStep('joinPick');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not look up that invite.');
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async () => {
    resetError();
    setBusy('join');
    try {
      const result = await api.joinSpace(inviteCode, member);
      window.history.replaceState({}, '', window.location.pathname);
      onEnter({ member: result.member, token: result.token, isDemo: false }, result.state);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not join the space.');
      setBusy(null);
    }
  };

  const goBackToLanding = () => {
    setStep('landing');
    setError('');
    setInviteInfo(null);
    if (inviteFromUrl) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const available = inviteInfo?.availableMembers ?? ['dublin', 'hongKong'];

  const renderMemberChoices = () => (
    <div className="choice-grid" role="group" aria-label="Choose who you are">
      <button
        type="button"
        className={`choice-card ${member === 'dublin' ? 'is-selected' : ''}`}
        onClick={() => setMember('dublin')}
        aria-pressed={member === 'dublin'}
      >
        <Avatar member="dublin" name="Jide" size="md" />
        <span className="choice-copy">
          <strong>Jide</strong>
          <span>
            <MapPin size={12} /> Dublin
          </span>
        </span>
        <span className="choice-check" aria-hidden="true">
          {member === 'dublin' ? <Check size={14} /> : null}
        </span>
      </button>
      <button
        type="button"
        className={`choice-card ${member === 'hongKong' ? 'is-selected' : ''}`}
        onClick={() => setMember('hongKong')}
        aria-pressed={member === 'hongKong'}
      >
        <Avatar member="hongKong" name="Kimmy" size="md" />
        <span className="choice-copy">
          <strong>Kimmy</strong>
          <span>
            <MapPin size={12} /> Hong Kong
          </span>
        </span>
        <span className="choice-check" aria-hidden="true">
          {member === 'hongKong' ? <Check size={14} /> : null}
        </span>
      </button>
    </div>
  );

  return (
    <div className="onboarding">
      <section className="onboarding-story">
        <div className="onboarding-story-inner">
          <div className="onboarding-brand">
            <span className="brand-badge brand-badge--dark">
              <BrandMark size={42} />
            </span>
            <span className="onboarding-wordmark">Kimmie</span>
          </div>

          <div className="onboarding-hero">
            <div className="eyebrow eyebrow--gold">A PRIVATE PLACE FOR THE DISTANCE</div>
            <h1>
              Two cities.
              <br />
              <em>One day at a time.</em>
            </h1>
            <p>
              A planner for the road from match to meet to welcome home — your two clocks, the
              plan in focus, and a quiet record of everything you’re building toward.
            </p>
          </div>

          <div className="onboarding-features">
            {PREVIEW_FEATURES.map(({ icon: Icon, title, copy }) => (
              <div className="onboarding-feature" key={title}>
                <span className="feature-icon">
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <span>{copy}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="onboarding-foot">
            <span>Dublin</span>
            <span className="route-line" aria-hidden="true" />
            <span>Hong Kong</span>
            <span className="onboarding-foot-dot">·</span>
            <span>Built for the long way home</span>
          </div>
        </div>
        <div className="onboarding-orbit onboarding-orbit--one" aria-hidden="true" />
        <div className="onboarding-orbit onboarding-orbit--two" aria-hidden="true" />
      </section>

      <section className="onboarding-panel">
        <div className="onboarding-card">
          {step === 'landing' ? (
            <>
              <div className="eyebrow">START HERE</div>
              <h2>Make a little place for the two of you.</h2>
              <p className="lede">
                One invite code keeps your space private. No ads, no audience — just your days,
                your milestones and your paper trail in one calm corner.
              </p>

              <div className="stack-md">
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  onClick={() => {
                    setStep('create');
                    resetError();
                  }}
                >
                  Start our space
                  <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--block"
                  onClick={() => {
                    setStep('join');
                    resetError();
                  }}
                >
                  Join with an invite code
                </button>
              </div>

              <div className="or-divider">
                <span>or</span>
              </div>

              <button
                type="button"
                className="preview-link"
                onClick={() => void handleDemo()}
                disabled={busy !== null}
              >
                {busy === 'demo' ? (
                  <>
                    <span className="btn-spinner" /> Opening the preview…
                  </>
                ) : (
                  <>
                    Explore the preview <ArrowRight size={15} />
                  </>
                )}
              </button>

              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}

              <p className="fine-print">
                <Lock size={13} /> Invite-only. The preview is sample data for exploring — don’t add
                real private documents to it.
              </p>
            </>
          ) : null}

          {step === 'create' ? (
            <>
              <button type="button" className="back-link" onClick={goBackToLanding}>
                <ArrowLeft size={15} /> Back
              </button>
              <div className="eyebrow">NEW SPACE</div>
              <h2>Who are you?</h2>
              <p className="lede">
                We’ll set up your side of the space first. Your partner joins with the invite code
                that comes next.
              </p>
              {renderMemberChoices()}
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => void handleCreate()}
                disabled={busy !== null}
              >
                {busy === 'create' ? (
                  <>
                    <span className="btn-spinner" /> Creating our space…
                  </>
                ) : (
                  <>
                    Create our space <ArrowRight size={17} />
                  </>
                )}
              </button>
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
              <p className="fine-print">
                <Lock size={13} /> Only someone with your invite code can join.
              </p>
            </>
          ) : null}

          {step === 'join' ? (
            <>
              <button type="button" className="back-link" onClick={goBackToLanding}>
                <ArrowLeft size={15} /> Back
              </button>
              <div className="eyebrow">JOIN A SPACE</div>
              <h2>Enter your invite code.</h2>
              <p className="lede">
                Ask your partner for the six-character code from their Settings, or open their
                invite link directly.
              </p>
              <form
                className="stack-md"
                onSubmit={(event) => {
                  event.preventDefault();
                  void lookupInvite(inviteCode);
                }}
              >
                <label className="field">
                  <span>Invite code</span>
                  <input
                    className="code-input"
                    value={inviteCode}
                    onChange={(event) => {
                      setInviteCode(
                        event.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 6),
                      );
                      resetError();
                    }}
                    placeholder="ABC123"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={6}
                    inputMode="text"
                  />
                </label>
                <button
                  type="submit"
                  className="btn btn--primary btn--block"
                  disabled={busy !== null}
                >
                  {busy === 'lookup' ? (
                    <>
                      <span className="btn-spinner" /> Looking for your space…
                    </>
                  ) : (
                    <>
                      Find our space <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
              <p className="fine-print">
                <Lock size={13} /> Already using this space on another device? Open Settings on
                that device and choose <strong>Copy device link</strong>, then open that link in
                this browser.
              </p>
            </>
          ) : null}

          {step === 'joinPick' ? (
            <>
              <button type="button" className="back-link" onClick={goBackToLanding}>
                <ArrowLeft size={15} /> Back
              </button>
              <div className="eyebrow">YOU’RE INVITED</div>
              <h2>
                {inviteInfo
                  ? `Join ${inviteInfo.names.dublin} & ${inviteInfo.names.hongKong}’s space.`
                  : 'Looking up your invite…'}
              </h2>
              {busy === 'lookup' ? (
                <div className="stack-md">
                  <div className="skeleton skeleton--line" />
                  <div className="skeleton skeleton--line skeleton--short" />
                </div>
              ) : (
                <>
                  <p className="lede">
                    Choose your side of the relay. Your partner will see when you step in.
                  </p>
                  <div className="choice-grid" role="group" aria-label="Choose who you are">
                    {(['dublin', 'hongKong'] as MemberId[]).map((id) => {
                      const isAvailable = available.includes(id);
                      const displayName =
                        inviteInfo?.names[id] ?? (id === 'dublin' ? 'Jide' : 'Kimmy');
                      const city = id === 'dublin' ? 'Dublin' : 'Hong Kong';
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`choice-card ${member === id ? 'is-selected' : ''}`}
                          onClick={() => setMember(id)}
                          disabled={!isAvailable}
                          aria-pressed={member === id}
                        >
                          <Avatar member={id} name={displayName} size="md" />
                          <span className="choice-copy">
                            <strong>{displayName}</strong>
                            <span>
                              <MapPin size={12} /> {city}
                            </span>
                            {!isAvailable ? <small>Already in the space</small> : null}
                          </span>
                          <span className="choice-check" aria-hidden="true">
                            {member === id ? <Check size={14} /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--block"
                    onClick={() => void handleJoin()}
                    disabled={busy !== null}
                  >
                    {busy === 'join' ? (
                      <>
                        <span className="btn-spinner" /> Stepping inside…
                      </>
                    ) : (
                      <>
                        Step inside <ArrowRight size={17} />
                      </>
                    )}
                  </button>
                </>
              )}
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
            </>
          ) : null}

          {installHint}

          <div className="onboarding-mini-route" aria-hidden="true">
            <Route size={14} />
            <span>Dublin</span>
            <span className="mini-route-line" />
            <span>Hong Kong</span>
          </div>
        </div>
      </section>
    </div>
  );
}
