import { useState, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Pin,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  SUGGESTED_TASKS,
  type MemberId,
  type Milestone,
  type SpaceState,
} from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { getPlanTiming, planLinkHref } from '../lib/plan';
import { formatDateKeyShort, localDateKey } from '../lib/time';
import { Modal } from './Modal';

interface JourneyScreenProps {
  state: SpaceState;
  now: Date;
  activeMember: MemberId;
  token: string;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type ModalState =
  | { mode: 'add' }
  | { mode: 'task'; milestone: Milestone; tick: boolean };

function daysToHugLabel(milestone: Milestone): string {
  return milestone.title.trim().slice(0, 60);
}

export function JourneyScreen({
  state,
  now,
  activeMember,
  token,
  onState,
  onNotify,
}: JourneyScreenProps) {
  const todayKey = localDateKey(now, state.members[activeMember].timeZone);
  const total = state.milestones.length;
  const doneCount = state.milestones.filter((milestone) => milestone.done).length;
  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const [modal, setModal] = useState<ModalState | null>(null);
  const [titleValue, setTitleValue] = useState('');
  const [descriptionValue, setDescriptionValue] = useState('');
  const [linkValue, setLinkValue] = useState('');
  const [showCounterValue, setShowCounterValue] = useState(false);
  const [startDateValue, setStartDateValue] = useState('');
  const [targetDateValue, setTargetDateValue] = useState('');
  const [activeValue, setActiveValue] = useState(false);
  const [dateValue, setDateValue] = useState('');
  const [noteValue, setNoteValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState<{
    id: string;
    action: 'reopen' | 'pin' | 'promote';
  } | null>(null);

  const openAddModal = (suggestion?: { title: string; description: string }) => {
    setModal({ mode: 'add' });
    setTitleValue(suggestion?.title ?? '');
    setDescriptionValue(suggestion?.description ?? '');
    setLinkValue('');
    setShowCounterValue(false);
    setStartDateValue('');
    setTargetDateValue('');
    setActiveValue(false);
    setDateValue(todayKey);
    setNoteValue('');
    setModalError('');
  };

  const openTickModal = (milestone: Milestone) => {
    setModal({ mode: 'task', milestone, tick: true });
    setTitleValue(milestone.title);
    setDescriptionValue(milestone.description);
    setLinkValue(milestone.link);
    setShowCounterValue(milestone.showCounter);
    setStartDateValue(milestone.startDate ?? '');
    setTargetDateValue(milestone.targetDate ?? '');
    setActiveValue(false);
    setDateValue(milestone.date ?? todayKey);
    setNoteValue(milestone.note);
    setModalError('');
  };

  const openEditModal = (milestone: Milestone) => {
    setModal({ mode: 'task', milestone, tick: false });
    setTitleValue(milestone.title);
    setDescriptionValue(milestone.description);
    setLinkValue(milestone.link);
    setShowCounterValue(milestone.showCounter);
    setStartDateValue(milestone.startDate ?? '');
    setTargetDateValue(milestone.targetDate ?? '');
    setActiveValue(milestone.active && !milestone.done);
    setDateValue(milestone.date ?? todayKey);
    setNoteValue(milestone.note);
    setModalError('');
  };

  const closeModal = () => {
    if (saving) {
      return;
    }
    setModal(null);
    setModalError('');
  };

  const saveModal = async (event: FormEvent) => {
    event.preventDefault();
    if (!modal) {
      return;
    }
    const title = titleValue.trim();
    if (!title) {
      setModalError('Give this plan a name.');
      return;
    }
    if (title.length > 100) {
      setModalError('Keep the plan name under 100 characters.');
      return;
    }

    if (modal.mode === 'add') {
      if (startDateValue && targetDateValue && targetDateValue < startDateValue) {
        setModalError('The target date needs to be on or after the start date.');
        return;
      }
      setSaving(true);
      setModalError('');
      try {
        const nextState = await api.createMilestone(token, {
          title,
          description: descriptionValue.trim(),
          link: linkValue.trim(),
          showCounter: showCounterValue,
          startDate: startDateValue || null,
          targetDate: targetDateValue || null,
          active: activeValue,
        });
        onState(nextState);
        setModal(null);
        onNotify(activeValue ? 'Plan added and pinned to Our day.' : 'Added to the Hug List.');
      } catch (caught) {
        setModalError(caught instanceof ApiError ? caught.message : 'Could not add this plan.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const completionEdit = modal.tick || modal.milestone.done;
    if (completionEdit && !dateValue) {
      setModalError('Choose the date this plan was ticked off.');
      return;
    }
    if (!completionEdit && startDateValue && targetDateValue && targetDateValue < startDateValue) {
      setModalError('The target date needs to be on or after the start date.');
      return;
    }

    setSaving(true);
    setModalError('');
    try {
      const payload = completionEdit
        ? {
            title,
            description: descriptionValue.trim(),
            done: true,
            date: dateValue,
            note: noteValue,
          }
        : {
            title,
            description: descriptionValue.trim(),
            link: linkValue.trim(),
            showCounter: showCounterValue,
            startDate: startDateValue || null,
            targetDate: targetDateValue || null,
            active: activeValue,
          };
      const nextState = await api.updateMilestone(token, modal.milestone.id, payload);
      onState(nextState);
      setModal(null);
      onNotify(modal.tick ? `${title} ticked off.` : 'Plan updated.');
    } catch (caught) {
      setModalError(caught instanceof ApiError ? caught.message : 'Could not save this plan.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (milestone: Milestone) => {
    setBusy({ id: milestone.id, action: 'pin' });
    try {
      const nextState = await api.updateMilestone(token, milestone.id, {
        active: !milestone.active,
      });
      onState(nextState);
      onNotify(milestone.active ? 'Unpinned from Our day.' : 'Pinned to Our day.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not update the active plan.',
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  const promoteToDaysToHug = async (milestone: Milestone) => {
    if (!milestone.targetDate) {
      return;
    }
    const label = daysToHugLabel(milestone);
    if (state.nextVisit?.date === milestone.targetDate && state.nextVisit.label === label) {
      return;
    }
    if (
      state.nextVisit &&
      !window.confirm(
        `Replace the current Days to Hug date (${state.nextVisit.date} · ${state.nextVisit.label}) with this plan’s target date (${milestone.targetDate})?`,
      )
    ) {
      return;
    }
    setBusy({ id: milestone.id, action: 'promote' });
    try {
      const nextState = await api.updateSpace(token, {
        nextVisit: { date: milestone.targetDate, label },
      });
      onState(nextState);
      onNotify('Days to Hug now counts down to this plan.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not set Days to Hug.',
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  const reopenMilestone = async (milestone: Milestone) => {
    const confirmed = window.confirm(
      'Reopen this plan? Its automatic entry in the Evidence Garden will be removed.',
    );
    if (!confirmed) {
      return;
    }
    setBusy({ id: milestone.id, action: 'reopen' });
    try {
      const nextState = await api.updateMilestone(token, milestone.id, { done: false });
      onState(nextState);
      onNotify(`${milestone.title} is back up ahead.`);
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not reopen this plan.',
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  const removeMilestone = async (milestone: Milestone): Promise<boolean> => {
    const message = milestone.done
      ? `Remove “${milestone.title}” from the Hug List? Its Evidence Garden entry will also be removed.`
      : `Remove “${milestone.title}” from the Hug List?`;
    if (!window.confirm(message)) {
      return false;
    }
    setSaving(true);
    try {
      const nextState = await api.deleteMilestone(token, milestone.id);
      onState(nextState);
      onNotify('Removed from the Hug List.');
      return true;
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not remove this plan.',
        'error',
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const isAdd = modal?.mode === 'add';
  const completionFields = modal?.mode === 'task' && (modal.tick || modal.milestone.done);
  const planFields = modal !== null && !completionFields;
  const modalTitle = isAdd ? 'Add a plan' : modal?.tick ? 'Tick it off' : 'Edit plan';
  const modalEyebrow = isAdd ? 'A NEW PLAN' : 'THE HUG LIST';

  return (
    <div className="page journey-page">
      <header className="page-head page-head--with-action">
        <div>
          <div className="eyebrow">THE HUG LIST</div>
          <h1>Our plans.</h1>
          <p className="page-sub">
            Steps from match to meet to welcome home. Pin one to keep it in focus on Our day.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--sm page-head-action"
          onClick={() => openAddModal()}
        >
          <Plus size={16} /> Add a plan
        </button>
      </header>

      {total > 0 ? (
        <div className="plans-progress">
          <div className="progress-bar" aria-hidden="true">
            <span style={{ width: `${progressPct}%` }} />
          </div>
          <span>
            {doneCount} of {total} {total === 1 ? 'plan' : 'plans'} ticked off.
          </span>
        </div>
      ) : null}

      {total === 0 ? (
        <div className="card empty-state huglist-empty">
          <span className="empty-icon">
            <Sparkles size={22} />
          </span>
          <h3>No plans yet.</h3>
          <p>
            Add the first one whenever it’s real — a paperwork ceremony, a visa, a flight, or a
            day to look forward to.
          </p>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => openAddModal()}>
            <Plus size={16} /> Add your first plan
          </button>
        </div>
      ) : (
        <section className="card plans-card">
          <div className="plans-list">
            {state.milestones.map((milestone) => {
              const itemBusy = busy?.id === milestone.id;
              const timing = getPlanTiming(milestone, todayKey);
              const hasDates = Boolean(milestone.startDate || milestone.targetDate);
              const onDaysToHug = Boolean(
                milestone.targetDate &&
                  state.nextVisit?.date === milestone.targetDate &&
                  state.nextVisit.label === daysToHugLabel(milestone),
              );
              return (
                <article
                  key={milestone.id}
                  className={`plan-row ${milestone.done ? 'is-done' : ''} ${
                    milestone.active ? 'is-active' : ''
                  }`}
                >
                  <div className={`plan-check ${milestone.done ? 'is-done' : ''}`} aria-hidden="true">
                    {milestone.done ? <Check size={14} /> : null}
                  </div>
                  <div className="plan-body">
                    <div className="plan-head">
                      <div className="plan-title-wrap">
                        {milestone.active && !milestone.done ? (
                          <div className="plan-eyebrow">
                            <Pin size={11} /> ON OUR DAY
                          </div>
                        ) : null}
                        <h3>{milestone.title}</h3>
                      </div>
                      <div className="plan-icon-actions">
                        {!milestone.done ? (
                          <button
                            type="button"
                            className={`icon-btn plan-pin ${milestone.active ? 'is-active' : ''}`}
                            aria-label={milestone.active ? 'Unpin from Our day' : 'Pin to Our day'}
                            title={milestone.active ? 'Unpin from Our day' : 'Pin to Our day'}
                            aria-pressed={milestone.active}
                            onClick={() => void toggleActive(milestone)}
                            disabled={itemBusy}
                          >
                            <Pin size={16} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Edit plan"
                          title="Edit plan"
                          onClick={() => openEditModal(milestone)}
                        >
                          <Pencil size={15} />
                        </button>
                      </div>
                    </div>

                    {milestone.description ? (
                      <p className="plan-desc">{milestone.description}</p>
                    ) : null}
                    {!milestone.done && hasDates ? (
                      <p className="plan-meta">{timing.summary}</p>
                    ) : null}
                    {milestone.done && milestone.note ? (
                      <p className="milestone-note">“{milestone.note}”</p>
                    ) : null}

                    <div className="plan-foot">
                      {milestone.link ? (
                        <a
                          className="plan-link"
                          href={planLinkHref(milestone.link, token)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={13} /> Open our plan
                        </a>
                      ) : null}
                      {!milestone.done && milestone.targetDate ? (
                        onDaysToHug ? (
                          <span className="plan-days-badge">
                            <CalendarDays size={13} /> On Days to Hug
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="text-btn plan-days-btn"
                            onClick={() => void promoteToDaysToHug(milestone)}
                            disabled={itemBusy}
                          >
                            <CalendarDays size={13} />{' '}
                            {itemBusy && busy?.action === 'promote'
                              ? 'Setting…'
                              : 'Use as Days to Hug'}
                          </button>
                        )
                      ) : null}
                      {milestone.done ? (
                        <>
                          <span className="plan-done">
                            <CheckCircle2 size={13} /> Ticked off
                            {milestone.date ? ` ${formatDateKeyShort(milestone.date)}` : ''}
                          </span>
                          <button
                            type="button"
                            className="text-btn text-btn--muted"
                            onClick={() => void reopenMilestone(milestone)}
                            disabled={itemBusy}
                          >
                            {itemBusy && busy?.action === 'reopen' ? 'Reopening…' : 'Reopen'}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => openTickModal(milestone)}
                        >
                          <Check size={14} /> Tick it off
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <Modal
        open={modal !== null}
        onClose={closeModal}
        eyebrow={modalEyebrow}
        title={modalTitle}
        size="md"
      >
        {modal ? (
          <form className="form-stack" onSubmit={(event) => void saveModal(event)}>
            {isAdd ? (
              <p className="modal-lede">
                Only add what’s real or what you both want to plan. Add dates to unlock the
                duration counter, and pin one plan to Our day.
              </p>
            ) : null}
            <label className="field">
              <span>Plan name</span>
              <input
                type="text"
                value={titleValue}
                onChange={(event) => {
                  setTitleValue(event.target.value.slice(0, 100));
                  if (modalError) {
                    setModalError('');
                  }
                }}
                placeholder="Paperwork ceremony in Hong Kong"
                maxLength={100}
                required
              />
            </label>
            <label className="field">
              <span>A little detail (optional)</span>
              <textarea
                value={descriptionValue}
                onChange={(event) => setDescriptionValue(event.target.value.slice(0, 400))}
                placeholder="What does this plan mean, or what does it involve?"
                rows={2}
                maxLength={400}
              />
              <small>{descriptionValue.length} / 400</small>
            </label>

            {planFields ? (
              <>
                <label className="field">
                  <span>Plan link (optional)</span>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={linkValue}
                    onChange={(event) => {
                      setLinkValue(event.target.value.slice(0, 500));
                      if (modalError) {
                        setModalError('');
                      }
                    }}
                    placeholder="https://… or /api/plan"
                    maxLength={500}
                  />
                  <small>
                    Shows as an “Open our plan” button on this plan and on Our day. Use a full
                    https:// link, or the private Kimmie plan doc.
                  </small>
                </label>
                <button
                  type="button"
                  className="text-btn plan-doc-btn"
                  onClick={() => {
                    setLinkValue('/api/plan');
                    if (modalError) {
                      setModalError('');
                    }
                  }}
                >
                  Use our Kimmie plan doc
                </button>
                <div className="form-grid">
                  <label className="field">
                    <span>Start date (optional)</span>
                    <input
                      type="date"
                      value={startDateValue}
                      onChange={(event) => {
                        setStartDateValue(event.target.value);
                        if (modalError) {
                          setModalError('');
                        }
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>Target date (optional)</span>
                    <input
                      type="date"
                      value={targetDateValue}
                      onChange={(event) => {
                        setTargetDateValue(event.target.value);
                        if (modalError) {
                          setModalError('');
                        }
                      }}
                    />
                  </label>
                </div>
                <p className="fine-print">
                  A plan with a target date can also become your <strong>Days to Hug</strong> date
                  from the Hug List.
                </p>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={activeValue}
                    onChange={(event) => setActiveValue(event.target.checked)}
                  />
                  <span>
                    <strong>Pin this plan to Our day</strong>
                    <small>Show it on the dashboard. The countdown is optional below.</small>
                  </span>
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={showCounterValue}
                    onChange={(event) => setShowCounterValue(event.target.checked)}
                  />
                  <span>
                    <strong>Show a countdown on Our day</strong>
                    <small>
                      Optional. Leave it unticked to keep the plan simple — just the plan, no day
                      counter. Only applies when this plan is pinned.
                    </small>
                  </span>
                </label>
              </>
            ) : null}

            {completionFields ? (
              <>
                <label className="field">
                  <span>Date ticked off</span>
                  <input
                    type="date"
                    value={dateValue}
                    onChange={(event) => {
                      setDateValue(event.target.value);
                      if (modalError) {
                        setModalError('');
                      }
                    }}
                    required
                  />
                </label>
                <label className="field">
                  <span>A line for the memory (optional)</span>
                  <textarea
                    value={noteValue}
                    onChange={(event) => setNoteValue(event.target.value.slice(0, 500))}
                    placeholder="What made this moment? A tiny detail you’ll want to remember."
                    rows={3}
                    maxLength={500}
                  />
                  <small>{noteValue.length} / 500</small>
                </label>
                <p className="fine-print">
                  This also adds (or updates) a dated entry in your Evidence Garden.
                </p>
              </>
            ) : null}

            {isAdd ? (
              <div className="task-ideas">
                <span className="field-label">Need an idea? Tap one — edit it after.</span>
                <div className="task-suggestion-list">
                  {SUGGESTED_TASKS.map((suggestion) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      className={`idea-chip ${
                        titleValue === suggestion.title && descriptionValue === suggestion.description
                          ? 'is-selected'
                          : ''
                      }`}
                      onClick={() => {
                        setTitleValue(suggestion.title);
                        setDescriptionValue(suggestion.description);
                        if (modalError) {
                          setModalError('');
                        }
                      }}
                    >
                      {suggestion.title}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {modalError ? (
              <p className="form-error" role="alert">
                {modalError}
              </p>
            ) : null}
            <div className="form-actions">
              {modal.mode === 'task' ? (
                <button
                  type="button"
                  className="text-btn text-btn--danger"
                  onClick={() => void removeMilestone(modal.milestone).then((removed) => removed && setModal(null))}
                  disabled={saving}
                >
                  Remove plan
                </button>
              ) : (
                <span />
              )}
              <div className="form-actions-right">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving
                    ? 'Saving…'
                    : isAdd
                      ? 'Add to the list'
                      : modal.mode === 'task' && modal.tick
                        ? 'Tick it off'
                        : 'Save changes'}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
