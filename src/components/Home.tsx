import { useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  ExternalLink,
  Heart,
  Moon,
  Pencil,
  Pin,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { MEMBER_IDS, type MemberId, type MemberProfile, type SpaceState } from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { getPlanTiming, planLinkHref } from '../lib/plan';
import {
  computeDayOverlap,
  daysBetweenDateKeys,
  formatClock,
  formatDateKeyShort,
  formatLongDateInZone,
  formatWindowDuration,
  greetingFor,
  localDateKey,
  localMinutesOfDay,
  partOfDayLabel,
  zonedParts,
} from '../lib/time';
import { Modal } from './Modal';

interface HomeProps {
  state: SpaceState;
  now: Date;
  activeMember: MemberId;
  token: string;
  onState: (state: SpaceState) => void;
  onNavigate: (view: 'journey' | 'evidence') => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onOpenSettings: () => void;
  onOpenInvite: () => void;
}

function ClockBlock({ profile, now }: { profile: MemberProfile; now: Date }) {
  const { hour } = zonedParts(now, profile.timeZone);
  const daytime = hour >= 6 && hour < 19;
  return (
    <div className={`clock-block clock-block--${profile.id}`}>
      <div className="clock-city">
        <span className={`member-dot member-dot--${profile.id}`} />
        <span>{profile.city}</span>
      </div>
      <div className="clock-time">{formatClock(now, profile.timeZone)}</div>
      <div className="clock-meta">
        <span>
          {daytime ? <Sun size={13} /> : <Moon size={13} />}
          {partOfDayLabel(now, profile.timeZone)}
        </span>
        <span>{formatDateKeyShort(localDateKey(now, profile.timeZone))}</span>
      </div>
      <div className="clock-name">{profile.name}</div>
    </div>
  );
}

function CouplePolaroids({
  token,
  state,
  activeMember,
  onState,
  onNotify,
}: {
  token: string;
  state: SpaceState;
  activeMember: MemberId;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busyMember, setBusyMember] = useState<MemberId | null>(null);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const member = activeMember;
    event.target.value = '';
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      onNotify('Choose a photo file — JPG, PNG or WebP works best.', 'error');
      return;
    }
    setBusyMember(member);
    try {
      const next = await api.uploadMemberPhoto(token, member, file);
      onState(next);
      onNotify('Your photo is saved.');
    } catch (caught) {
      onNotify(caught instanceof ApiError ? caught.message : 'Could not save your photo.', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  const handleRemove = async (member: MemberId) => {
    setBusyMember(member);
    try {
      const next = await api.removeMemberPhoto(token, member);
      onState(next);
      onNotify('Your photo was removed.');
    } catch (caught) {
      onNotify(caught instanceof ApiError ? caught.message : 'Could not remove your photo.', 'error');
    } finally {
      setBusyMember(null);
    }
  };

  return (
    <div className="photo-ring" role="group" aria-label="Our photos">
      <svg className="photo-ring-tangle" viewBox="0 0 230 176" aria-hidden="true">
        <defs>
          <linearGradient id="tangleStroke" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f06292" />
            <stop offset="0.55" stopColor="#d4856a" />
            <stop offset="1" stopColor="#f8b4cc" />
          </linearGradient>
        </defs>
        <path d="M116 10 C161 6 206 34 214 78 C222 122 194 160 150 170 C112 179 68 177 38 152 C10 128 -2 88 16 54 C34 22 74 8 112 12 C148 16 184 44 190 82 C196 120 168 152 128 162 C92 171 52 160 30 130 C10 102 16 64 44 38 C68 16 100 12 128 20" />
        <path className="photo-ring-tangle-dash" d="M32 150 C12 128 8 90 26 60 C46 28 86 16 124 22 C162 28 196 58 198 96 C200 134 168 160 130 168" />
      </svg>

      {MEMBER_IDS.map((member) => {
        const name = state.members[member].name;
        const photo = state.memberPhotos?.[member] ?? null;
        const isOwn = member === activeMember;
        const busy = busyMember === member;
        const caption = busy ? 'saving…' : `${name.toLowerCase()}.`;
        return (
          <div
            key={member}
            className={`photo-card photo-card--${member}${photo ? '' : ' is-empty'}${
              isOwn ? ' is-own' : ''
            }${busy ? ' is-busy' : ''}`}
          >
            {isOwn ? (
              <button
                type="button"
                className="photo-card-btn"
                onClick={() => inputRef.current?.click()}
                disabled={busyMember !== null}
                aria-label={photo ? 'Change your photo' : 'Add your photo'}
              >
                <span className="photo-card-frame">
                  {photo ? (
                    <img
                      src={api.memberPhotoUrl(token, member, photo.updatedAt)}
                      alt={`${name}’s photo`}
                    />
                  ) : (
                    <>
                      <Camera size={18} aria-hidden="true" />
                      <span>
                        add
                        <br />
                        yours
                      </span>
                    </>
                  )}
                </span>
                <span className="photo-card-caption">{caption}</span>
              </button>
            ) : (
              <div
                className="photo-card-btn photo-card-btn--static"
                aria-label={photo ? `${name}’s photo` : `Waiting for ${name}’s photo`}
              >
                <span className="photo-card-frame">
                  {photo ? (
                    <img
                      src={api.memberPhotoUrl(token, member, photo.updatedAt)}
                      alt={`${name}’s photo`}
                    />
                  ) : (
                    <>
                      <Heart size={16} aria-hidden="true" />
                      <span>
                        waiting
                        <br />
                        for {name.toLowerCase()}
                      </span>
                    </>
                  )}
                </span>
                <span className="photo-card-caption">{caption}</span>
              </div>
            )}
            {isOwn && photo && !busy ? (
              <button
                type="button"
                className="photo-card-remove"
                onClick={() => void handleRemove(member)}
                aria-label="Remove your photo"
                title="Remove your photo"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
        );
      })}

      <Heart className="photo-ring-heart" size={15} fill="currentColor" aria-hidden="true" />
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => void handleFile(event)}
      />
    </div>
  );
}

export function Home({
  state,
  now,
  activeMember,
  token,
  onState,
  onNavigate,
  onNotify,
  onOpenSettings,
  onOpenInvite,
}: HomeProps) {
  const me = state.members[activeMember];
  const partnerId: MemberId = activeMember === 'dublin' ? 'hongKong' : 'dublin';
  const partner = state.members[partnerId];
  const dublin = state.members.dublin;
  const hongKong = state.members.hongKong;

  const dublinDayKey = localDateKey(now, dublin.timeZone);
  const dublinMinute = localMinutesOfDay(now, dublin.timeZone);
  const overlap = useMemo(
    () => computeDayOverlap(now, dublin, hongKong),
    // Recompute when the Dublin day/minute or either awake window changes.
    [dublinDayKey, dublinMinute, dublin.timeZone, dublin.awakeStart, dublin.awakeEnd, hongKong.timeZone, hongKong.awakeStart, hongKong.awakeEnd],
  );

  const [visitOpen, setVisitOpen] = useState(false);
  const [visitDate, setVisitDate] = useState(state.nextVisit?.date ?? '');
  const [visitLabel, setVisitLabel] = useState(state.nextVisit?.label ?? '');
  const [visitBusy, setVisitBusy] = useState(false);
  const [visitError, setVisitError] = useState('');

  const openVisitModal = () => {
    setVisitDate(state.nextVisit?.date ?? '');
    setVisitLabel(state.nextVisit?.label ?? '');
    setVisitError('');
    setVisitOpen(true);
  };

  const saveVisit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!visitDate) {
      setVisitError('Choose a date — or close this if it isn’t confirmed yet.');
      return;
    }
    setVisitBusy(true);
    setVisitError('');
    try {
      const nextState = await api.updateSpace(token, {
        nextVisit: { date: visitDate, label: visitLabel },
      });
      onState(nextState);
      setVisitOpen(false);
      onNotify('Days to Hug date saved.');
    } catch (caught) {
      setVisitError(caught instanceof ApiError ? caught.message : 'Could not save the date.');
    } finally {
      setVisitBusy(false);
    }
  };

  const clearVisit = async () => {
    setVisitBusy(true);
    setVisitError('');
    try {
      const nextState = await api.updateSpace(token, { nextVisit: null });
      onState(nextState);
      setVisitOpen(false);
      onNotify('Days to Hug date cleared.');
    } catch (caught) {
      setVisitError(caught instanceof ApiError ? caught.message : 'Could not clear the date.');
    } finally {
      setVisitBusy(false);
    }
  };

  const todayKey = localDateKey(now, me.timeZone);
  const daysToVisit = state.nextVisit ? daysBetweenDateKeys(todayKey, state.nextVisit.date) : null;
  const activePlan = state.milestones.find((milestone) => milestone.active && !milestone.done);
  const hasMilestones = state.milestones.length > 0;
  const planTiming = activePlan ? getPlanTiming(activePlan, todayKey) : null;
  const showActiveCounter = Boolean(
    activePlan?.showCounter && (activePlan.startDate || activePlan.targetDate),
  );
  const relayIncomplete = state.joinedMembers.length < 2 && !state.isDemo;

  const visitHeadline =
    daysToVisit === null ? (
      <>
        <span className="hug-number hug-number--soft">No date</span>{' '}
        <span className="hug-tail">yet — and that’s okay.</span>
      </>
    ) : daysToVisit > 0 ? (
      <>
        <span className="hug-number">{daysToVisit}</span>{' '}
        <span className="hug-unit">{daysToVisit === 1 ? 'day' : 'days'}</span>{' '}
        <span className="hug-tail">until our next hug.</span>
      </>
    ) : daysToVisit === 0 ? (
      <>
        <span className="hug-number">Today</span>{' '}
        <span className="hug-tail">is the day.</span>
      </>
    ) : (
      <>
        <span className="hug-number">Together</span>{' '}
        <span className="hug-tail">for {Math.abs(daysToVisit)} days since that visit.</span>
      </>
    );

  return (
    <div className="page home-page">
      <header className="page-head page-head--simple home-head">
        <div className="home-head-copy">
          <div className="eyebrow">{formatLongDateInZone(now, me.timeZone)}</div>
          <h1>
            {greetingFor(now, me.timeZone)}, {me.name}.
          </h1>
        </div>
        <CouplePolaroids
          token={token}
          state={state}
          activeMember={activeMember}
          onState={onState}
          onNotify={onNotify}
        />
      </header>

      {relayIncomplete ? (
        <div className="invite-banner">
          <div className="invite-banner-copy">
            <span className="invite-banner-icon">
              <Sparkles size={16} />
            </span>
            <div>
              <strong>{partner.name} hasn’t joined yet.</strong>
              <span>Share your invite code or link so you’re both in the same space.</span>
            </div>
          </div>
          <button type="button" className="btn btn--primary btn--sm" onClick={onOpenInvite}>
            Share invite
          </button>
        </div>
      ) : null}

      {!state.nextVisit ? (
        <div className="home-focus-toolbar">
          <button type="button" className="focus-countdown-btn" onClick={openVisitModal}>
            <CalendarDays size={15} /> Start the countdown
          </button>
        </div>
      ) : null}

      <section className={`home-focus-grid ${state.nextVisit ? '' : 'home-focus-grid--solo'}`}>
        {state.nextVisit ? (
          <article className="next-hug-card next-hug-card--simple">
            <div className="next-hug-glow" aria-hidden="true" />
            <div className="next-hug-top">
              <div className="eyebrow eyebrow--gold">
                <CalendarDays size={13} /> DAYS TO HUG
              </div>
              <button
                type="button"
                className="hero-edit"
                onClick={openVisitModal}
                aria-label="Edit Days to Hug"
                title="Set or edit our Days to Hug date"
              >
                <Pencil size={15} />
              </button>
            </div>

            <div className="hug-copy">
              <div className="hug-headline">{visitHeadline}</div>
              <div className="hug-meta">
                <span className="hug-label">{state.nextVisit.label}</span>
                <span className="hug-date">{state.nextVisit.date.replace(/-/g, '.')}</span>
              </div>
            </div>
          </article>
        ) : null}

        <article className={`active-plan-card ${activePlan ? 'active-plan-card--rich' : ''}`}>
          <div className="active-plan-top">
            <div className="eyebrow active-plan-eyebrow">
              <Pin size={13} /> {activePlan ? 'ACTIVE PLAN' : 'OUR PLAN'}
            </div>
          </div>

          {activePlan && planTiming ? (
            <>
              <h2>{activePlan.title}</h2>
              {activePlan.description ? (
                <p className="active-plan-desc">{activePlan.description}</p>
              ) : null}
              {showActiveCounter ? (
                <>
                  <div className="active-plan-counter">
                    <span className="active-plan-number">{planTiming.big}</span>{' '}
                    {planTiming.unit ? (
                      <span className="active-plan-unit">{planTiming.unit}</span>
                    ) : null}{' '}
                    <span className="active-plan-tail">{planTiming.tail}</span>
                  </div>
                  {planTiming.detail ? (
                    <p className="active-plan-detail">{planTiming.detail}</p>
                  ) : null}
                </>
              ) : null}
              {activePlan.link ? (
                <a
                  className="active-plan-doc-link"
                  href={planLinkHref(activePlan.link, token)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} /> Open our plan
                </a>
              ) : null}
              {showActiveCounter && planTiming.progressPct !== null ? (
                <div className="active-plan-progress" aria-hidden="true">
                  <span style={{ width: `${planTiming.progressPct}%` }} />
                </div>
              ) : null}
              <button
                type="button"
                className="text-btn active-plan-link"
                onClick={() => onNavigate('journey')}
              >
                Open the Hug List →
              </button>
            </>
          ) : (
            <>
              <h2>{hasMilestones ? 'No plan in focus.' : 'No plans yet.'}</h2>
              <p className="active-plan-empty-copy">
                {hasMilestones
                  ? 'Choose one on the Hug List and pin it here to see its counter.'
                  : 'Add your first plan on the Hug List — like the paperwork ceremony in Hong Kong — and pin it here.'}
              </p>
              <button
                type="button"
                className="btn btn--ghost btn--sm active-plan-link-btn"
                onClick={() => onNavigate('journey')}
              >
                Open the Hug List
              </button>
            </>
          )}
        </article>
      </section>

      <section className="card clocks-strip">
        <div className="clocks-grid clocks-strip-grid">
          <ClockBlock profile={dublin} now={now} />
          <div className="clock-bridge" aria-hidden="true">
            <span className="clock-bridge-hours">+{overlap.hoursApart}h</span>
            <small>ahead</small>
          </div>
          <ClockBlock profile={hongKong} now={now} />
        </div>
        <div className="clocks-strip-foot">
          <div className="clocks-strip-summary">
            <span className={`pill ${overlap.totalOverlapMin > 0 ? 'pill--gold' : 'pill--soft'}`}>
              {overlap.totalOverlapMin > 0
                ? `${formatWindowDuration(overlap.totalOverlapMin)} together`
                : 'No overlap today'}
            </span>
            <span className="clocks-strip-text">
              {overlap.windows.length > 0
                ? overlap.windows
                    .map((window) => `Dublin ${window.dublinRange} = Hong Kong ${window.hkRange}`)
                    .join(' · ')
                : 'No shared awake hours today.'}
            </span>
          </div>
          <button type="button" className="text-btn" onClick={onOpenSettings}>
            Adjust hours
          </button>
        </div>
      </section>

      <Modal
        open={visitOpen}
        onClose={() => setVisitOpen(false)}
        title="When’s the next hug?"
        eyebrow="DAYS TO HUG"
        size="sm"
      >
        <form className="form-stack" onSubmit={(event) => void saveVisit(event)}>
          <p className="modal-lede">
            No date yet? Leave this for now. Set it the moment the next visa or flight is
            confirmed — and change it any time.
          </p>
          <label className="field">
            <span>Date</span>
            <input
              type="date"
              value={visitDate}
              onChange={(event) => setVisitDate(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>A little note</span>
            <input
              type="text"
              value={visitLabel}
              onChange={(event) => setVisitLabel(event.target.value)}
              placeholder="When my Hong Kong visa is out"
              maxLength={60}
            />
            <small>Shown on the countdown card — a trip, a city, or the moment you’re waiting for.</small>
          </label>
          {visitError ? (
            <p className="form-error" role="alert">
              {visitError}
            </p>
          ) : null}
          <div className="form-actions">
            {state.nextVisit ? (
              <button
                type="button"
                className="text-btn text-btn--danger"
                onClick={() => void clearVisit()}
                disabled={visitBusy}
              >
                Clear date
              </button>
            ) : (
              <span />
            )}
            <div className="form-actions-right">
              <button type="button" className="btn btn--ghost" onClick={() => setVisitOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={visitBusy}>
                {visitBusy ? 'Saving…' : 'Save date'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
