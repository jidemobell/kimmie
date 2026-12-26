import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Copy,
  Moon,
  Pencil,
  Pin,
  Plane,
  Route,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import type { MemberId, MemberProfile, SpaceState } from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { getPlanTiming } from '../lib/plan';
import {
  computeDayOverlap,
  daysBetweenDateKeys,
  formatClock,
  formatDateKeyShort,
  formatLongDateInZone,
  formatWindowDuration,
  greetingFor,
  hoursApartLabel,
  localDateKey,
  localMinutesOfDay,
  partOfDayLabel,
  zonedParts,
  type OverlapWindow,
  type Segment,
} from '../lib/time';
import { Avatar } from './Brand';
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

function OverlapLane({
  label,
  city,
  segments,
  colorClass,
  nowPct,
}: {
  label: string;
  city: string;
  segments: Segment[];
  colorClass: string;
  nowPct: number;
}) {
  return (
    <div className="overlap-row">
      <div className="overlap-label">
        <span className={`legend-dot ${colorClass}`} />
        <span className="overlap-label-name">{label}</span>
        <small>{city}</small>
      </div>
      <div className="overlap-track">
        <div className="overlap-lane-bg" />
        {segments.map((segment) => (
          <span
            key={`${segment.start}-${segment.end}`}
            className={`overlap-seg ${colorClass}`}
            style={{
              left: `${(segment.start / 1440) * 100}%`,
              width: `${((segment.end - segment.start) / 1440) * 100}%`,
            }}
          />
        ))}
        <span className="overlap-now" style={{ left: `${nowPct}%` }} />
      </div>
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
  const doneCount = state.milestones.filter((milestone) => milestone.done).length;
  const totalMilestones = state.milestones.length;
  const activePlan = state.milestones.find((milestone) => milestone.active && !milestone.done);
  const nextMilestone = state.milestones.find((milestone) => !milestone.done && !milestone.active);
  const hasMilestones = totalMilestones > 0;
  const progressPct = hasMilestones ? Math.round((doneCount / totalMilestones) * 100) : 0;
  const latestEvidence = state.evidence[0];
  const nowPct = (dublinMinute / 1440) * 100;
  const planTiming = activePlan ? getPlanTiming(activePlan, todayKey) : null;

  const copyWindow = async (window: OverlapWindow) => {
    const text = `Dublin ${window.dublinRange} = Hong Kong ${window.hkRange} (${formatWindowDuration(window.durationMin)} overlap)`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Overlap times copied.');
    } catch {
      onNotify('Could not copy — select the times and copy manually.', 'error');
    }
  };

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
      <header className="page-head">
        <div>
          <div className="eyebrow">{formatLongDateInZone(now, me.timeZone)}</div>
          <h1>
            {greetingFor(now, me.timeZone)}, {me.name}.
          </h1>
          <p className="page-sub">Here’s how your two days line up.</p>
        </div>
        <div className="head-avatar">
          <Avatar member={activeMember} name={me.name} size="md" />
        </div>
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

      <section className="home-hero-grid">
        <article className="next-hug-card">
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
            {state.nextVisit ? (
              <div className="hug-meta">
                <span className="hug-label">{state.nextVisit.label}</span>
                <span className="hug-date">{state.nextVisit.date.replace(/-/g, '.')}</span>
              </div>
            ) : (
              <>
                <p className="hug-empty-copy">
                  When the next visa or flight is confirmed, set the date and we’ll start
                  counting.
                </p>
                <button type="button" className="btn btn--light btn--sm" onClick={openVisitModal}>
                  Start the countdown
                </button>
              </>
            )}
          </div>

          <div className="hug-route" aria-hidden="true">
            <div className="route-city">
              <span className="route-code">DUB</span>
              <span>Dublin</span>
            </div>
            <div className="route-track">
              <span className="route-line-dash" />
              <span className="route-plane">
                <Plane size={16} />
              </span>
            </div>
            <div className="route-city route-city--right">
              <span className="route-code">HKG</span>
              <span>Hong Kong</span>
            </div>
          </div>
        </article>

        <article className="card clocks-card">
          <div className="card-head">
            <div>
              <div className="eyebrow">TWO CLOCKS</div>
              <h2>Right now, for both of you</h2>
            </div>
            <span className="pill pill--soft">{hoursApartLabel(overlap.hoursApart)}</span>
          </div>
          <div className="clocks-grid">
            <ClockBlock profile={dublin} now={now} />
            <div className="clock-bridge" aria-hidden="true">
              <span className="clock-bridge-hours">+{overlap.hoursApart}h</span>
              <small>ahead</small>
            </div>
            <ClockBlock profile={hongKong} now={now} />
          </div>
        </article>
      </section>

      <section className="home-mid-grid">
        <article className="card overlap-card">
          <div className="card-head">
            <div>
              <div className="eyebrow">THE OVERLAP</div>
              <h2>Your shared awake hours</h2>
            </div>
            <div className="overlap-head-actions">
              <span className={`pill ${overlap.totalOverlapMin > 0 ? 'pill--gold' : 'pill--soft'}`}>
                {overlap.totalOverlapMin > 0
                  ? `${formatWindowDuration(overlap.totalOverlapMin)} together`
                  : 'No overlap today'}
              </span>
              <button
                type="button"
                className="text-btn"
                onClick={onOpenSettings}
                aria-label="Adjust awake hours in settings"
              >
                <SlidersHorizontal size={14} /> Adjust
              </button>
            </div>
          </div>

          <div
            className="overlap-chart"
            role="img"
            aria-label={`Today's awake hours. ${dublin.name}: ${dublin.awakeStart} to ${dublin.awakeEnd} in Dublin. ${hongKong.name}: ${hongKong.awakeStart} to ${hongKong.awakeEnd} in Hong Kong. ${overlap.totalOverlapMin} minutes overlap.`}
          >
            <div className="overlap-row overlap-row--axis">
              <div className="overlap-label" />
              <div className="overlap-track overlap-axis">
                {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hour) => (
                  <span
                    key={hour}
                    className={`axis-tick ${hour === 0 ? 'is-first' : ''} ${hour === 24 ? 'is-last' : ''}`}
                    style={
                      hour === 0
                        ? { left: 0 }
                        : hour === 24
                          ? { right: 0 }
                          : { left: `${(hour / 24) * 100}%` }
                    }
                  >
                    {String(hour).padStart(2, '0')}
                  </span>
                ))}
                <span className="overlap-now overlap-now--axis" style={{ left: `${nowPct}%` }}>
                  <span className="now-flag">Now</span>
                </span>
              </div>
            </div>
            <OverlapLane
              label={dublin.name}
              city="Dublin"
              segments={overlap.dublinSegments}
              colorClass="dublin"
              nowPct={nowPct}
            />
            <OverlapLane
              label={hongKong.name}
              city="Hong Kong"
              segments={overlap.hkSegments}
              colorClass="hk"
              nowPct={nowPct}
            />
            <OverlapLane
              label="Together"
              city="shared"
              segments={overlap.overlapSegments}
              colorClass="shared"
              nowPct={nowPct}
            />
            <div className="overlap-axis-caption">Dublin time · 24-hour clock</div>
          </div>

          {overlap.windows.length > 0 ? (
            <div className="overlap-windows">
              {overlap.windows.map((window) => (
                <div className="window-card" key={`${window.startMin}-${window.endMin}`}>
                  <div className="window-city">
                    <span className="window-city-label">Dublin</span>
                    <strong>{window.dublinRange}</strong>
                  </div>
                  <ArrowToArrow />
                  <div className="window-city">
                    <span className="window-city-label">Hong Kong</span>
                    <strong>{window.hkRange}</strong>
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--subtle"
                    onClick={() => void copyWindow(window)}
                    aria-label={`Copy overlap window ${window.dublinRange} Dublin, ${window.hkRange} Hong Kong`}
                    title="Copy times"
                  >
                    <Copy size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">
              <span>No awake hours line up today.</span>
              <button type="button" className="text-btn" onClick={onOpenSettings}>
                Adjust awake hours
              </button>
            </div>
          )}
        </article>

        <article className={`active-plan-card tone-${planTiming?.tone ?? 'empty'}`}>
          <div className="active-plan-top">
            <div className="eyebrow eyebrow--gold">
              <Pin size={13} /> {activePlan ? 'ACTIVE PLAN' : 'OUR PLAN'}
            </div>
            <button
              type="button"
              className="hero-edit"
              onClick={() => onNavigate('journey')}
              aria-label="Open the Hug List"
              title="Open the Hug List"
            >
              <Route size={15} />
            </button>
          </div>

          {activePlan && planTiming ? (
            <>
              <div className="active-plan-copy">
                <h2>{activePlan.title}</h2>
                {activePlan.description ? (
                  <p className="active-plan-desc">{activePlan.description}</p>
                ) : null}
              </div>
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
              {planTiming.progressPct !== null ? (
                <div className="active-plan-progress" aria-hidden="true">
                  <span style={{ width: `${planTiming.progressPct}%` }} />
                </div>
              ) : null}
              <button
                type="button"
                className="btn btn--light btn--block"
                onClick={() => onNavigate('journey')}
              >
                Open the Hug List
              </button>
            </>
          ) : (
            <>
              <h2>{hasMilestones ? 'No plan in focus.' : 'A fresh page.'}</h2>
              <p className="active-plan-empty-copy">
                {hasMilestones
                  ? 'Open the Hug List and pin one plan to Our day — its counter will live here.'
                  : 'Add your first plan on the Hug List — like the paperwork ceremony in Hong Kong — and pin it here.'}
              </p>
              <button
                type="button"
                className="btn btn--light btn--block active-plan-cta"
                onClick={() => onNavigate('journey')}
              >
                {hasMilestones ? 'Choose a plan' : 'Open the Hug List'}
              </button>
            </>
          )}
        </article>
      </section>

      <section className="home-bottom-grid">
        <button type="button" className="snippet-card" onClick={() => onNavigate('journey')}>
          <div className="snippet-icon snippet-icon--coral">
            <Route size={18} />
          </div>
          <div className="snippet-copy">
            <div className="eyebrow">
              {activePlan ? 'ALSO ON THE HUG LIST' : 'NEXT ON THE HUG LIST'}
            </div>
            <h3>
              {!hasMilestones
                ? 'Nothing set in stone yet.'
                : nextMilestone
                  ? nextMilestone.title
                  : activePlan
                    ? 'Just the active plan for now.'
                    : 'Every plan ticked off.'}
            </h3>
            <p>
              {!hasMilestones
                ? 'Add the first plan whenever it becomes real — paperwork, a flight, or a day to look forward to.'
                : nextMilestone
                  ? nextMilestone.description || 'A little step closer to the next hug.'
                  : activePlan
                    ? 'Add another plan whenever it becomes real.'
                    : 'The list is clear — and the table has two chairs.'}
            </p>
            {hasMilestones ? (
              <div className="snippet-progress">
                <div className="progress-bar">
                  <span style={{ width: `${progressPct}%` }} />
                </div>
                <span>
                  {doneCount} of {totalMilestones} ticked off
                </span>
              </div>
            ) : null}
          </div>
          <ArrowUpRight className="snippet-arrow" size={18} />
        </button>

        <button type="button" className="snippet-card" onClick={() => onNavigate('evidence')}>
          <div className="snippet-icon snippet-icon--teal">
            <Sprout size={18} />
          </div>
          <div className="snippet-copy">
            <div className="eyebrow">THE EVIDENCE GARDEN</div>
            <h3>
              {state.evidence.length === 0
                ? 'Nothing planted yet.'
                : `${state.evidence.length} ${state.evidence.length === 1 ? 'memory' : 'memories'} gathered.`}
            </h3>
            <p>
              {latestEvidence
                ? `Latest: ${latestEvidence.title}. ${state.evidence.length >= 8 ? 'It’s becoming a proper paper trail.' : 'Small entries become a strong paper trail.'}`
                : 'Start with the first hello, the first flight or a favourite photograph.'}
            </p>
          </div>
          <ArrowUpRight className="snippet-arrow" size={18} />
        </button>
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

function ArrowToArrow() {
  return (
    <span className="window-arrow" aria-hidden="true">
      ↔
    </span>
  );
}
