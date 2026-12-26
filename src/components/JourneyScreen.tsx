import { Fragment, useState, type CSSProperties, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Pencil,
  Pin,
  Plus,
  Route,
  Sparkles,
  Sprout,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  SUGGESTED_TASKS,
  type MemberId,
  type Milestone,
  type SpaceState,
} from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { getPlanTiming } from '../lib/plan';
import { formatDateKeyMedium, localDateKey } from '../lib/time';
import { Modal } from './Modal';

interface JourneyScreenProps {
  state: SpaceState;
  now: Date;
  activeMember: MemberId;
  token: string;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onNavigate: (view: 'evidence') => void;
}

type ModalState =
  | { mode: 'add' }
  | { mode: 'task'; milestone: Milestone; tick: boolean };

export function JourneyScreen({
  state,
  now,
  activeMember,
  token,
  onState,
  onNotify,
  onNavigate,
}: JourneyScreenProps) {
  const todayKey = localDateKey(now, state.members[activeMember].timeZone);
  const total = state.milestones.length;
  const doneCount = state.milestones.filter((milestone) => milestone.done).length;
  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const activePlan = state.milestones.find((milestone) => milestone.active && !milestone.done);
  const nextMilestone = state.milestones.find((milestone) => !milestone.done);
  const remaining = total - doneCount;

  const [modal, setModal] = useState<ModalState | null>(null);
  const [titleValue, setTitleValue] = useState('');
  const [descriptionValue, setDescriptionValue] = useState('');
  const [startDateValue, setStartDateValue] = useState('');
  const [targetDateValue, setTargetDateValue] = useState('');
  const [activeValue, setActiveValue] = useState(false);
  const [dateValue, setDateValue] = useState('');
  const [noteValue, setNoteValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState<{ id: string; action: 'reopen' | 'remove' | 'pin' } | null>(
    null,
  );

  const story =
    total === 0
      ? 'Nothing is set in stone. Add the first plan whenever it becomes real — a paperwork ceremony, a visa, a flight, or a day to look forward to.'
      : doneCount === total
        ? 'Everything on the list is ticked off. Now for the good part — the hug itself.'
        : activePlan
          ? `“${activePlan.title}” is in focus on Our day. ${remaining} to go — one little step at a time.`
          : `${remaining} to go. Pin one plan to Our day to keep it in focus.`;

  const openAddModal = (suggestion?: { title: string; description: string }) => {
    setModal({ mode: 'add' });
    setTitleValue(suggestion?.title ?? '');
    setDescriptionValue(suggestion?.description ?? '');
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
      onNotify(
        milestone.active ? 'Unpinned from Our day.' : 'Pinned to Our day — its counter is live.',
      );
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not update the active plan.',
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

  const removeMilestone = async (milestone: Milestone) => {
    const message = milestone.done
      ? `Remove “${milestone.title}” from the Hug List? Its Evidence Garden entry will also be removed.`
      : `Remove “${milestone.title}” from the Hug List?`;
    if (!window.confirm(message)) {
      return;
    }
    setBusy({ id: milestone.id, action: 'remove' });
    try {
      const nextState = await api.deleteMilestone(token, milestone.id);
      onState(nextState);
      onNotify('Removed from the Hug List.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not remove this plan.',
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  const isAdd = modal?.mode === 'add';
  const completionFields = modal?.mode === 'task' && (modal.tick || modal.milestone.done);
  const planFields = modal !== null && !completionFields;
  const modalTitle = isAdd ? 'Add a plan' : modal?.tick ? 'Tick it off' : 'Edit plan';
  const modalEyebrow = isAdd ? 'A NEW PLAN' : 'THE HUG LIST';

  return (
    <div className="page journey-page">
      <header className="page-head">
        <div>
          <div className="eyebrow">THE HUG LIST</div>
          <h1>The things we’re making happen.</h1>
          <p className="page-sub">
            Plans, milestones and days to look forward to. Add a plan when it becomes real — pin
            one to Our day to keep it in focus.
          </p>
        </div>
        <div className="head-avatar head-avatar--coral">
          <Route size={20} />
        </div>
      </header>

      <section className="journey-hero">
        <div className="journey-hero-copy">
          <div className="eyebrow eyebrow--gold">OUR LITTLE ROUTE</div>
          <h2>
            {total === 0
              ? 'A fresh page.'
              : `${doneCount} of ${total} ${total === 1 ? 'plan' : 'plans'} ticked off.`}
          </h2>
          <p>{story}</p>
          {total > 0 ? (
            <div className="route-strip" aria-hidden="true">
              {state.milestones.map((milestone, index) => (
                <Fragment key={milestone.id}>
                  {index > 0 ? (
                    <span
                      className={`route-strip-line ${
                        milestone.done && state.milestones[index - 1]?.done ? 'is-done' : ''
                      }`}
                    />
                  ) : null}
                  <span
                    className={`route-strip-node ${milestone.done ? 'is-done' : ''} ${
                      milestone.active ? 'is-active' : ''
                    } ${!milestone.done && nextMilestone?.id === milestone.id ? 'is-next' : ''}`}
                  >
                    {milestone.done ? <Check size={11} /> : null}
                  </span>
                </Fragment>
              ))}
            </div>
          ) : null}
        </div>
        {total > 0 ? (
          <div className="journey-ring-wrap">
            <div
              className="progress-ring"
              style={{ '--progress': `${progressPct}%` } as CSSProperties}
              role="img"
              aria-label={`${progressPct} percent of the Hug List ticked off`}
            >
              <div className="progress-ring-inner">
                <strong>{progressPct}%</strong>
                <span>of the way</span>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <div className="journey-toolbar">
        <div className="journey-callout">
          <div className="journey-callout-copy">
            <span className="journey-callout-icon">
              <Sprout size={16} />
            </span>
            <p>
              Ticked-off plans also plant themselves in your <strong>Evidence Garden</strong> with
              their date and note — no double entry.
            </p>
          </div>
          <button type="button" className="text-btn" onClick={() => onNavigate('evidence')}>
            Open the garden
          </button>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--sm journey-add-btn"
          onClick={() => openAddModal()}
        >
          <Plus size={16} /> Add a plan
        </button>
      </div>

      {total === 0 ? (
        <div className="card empty-state huglist-empty">
          <span className="empty-icon">
            <Sparkles size={22} />
          </span>
          <h3>Nothing set in stone yet.</h3>
          <p>
            Add a plan whenever it becomes real. Need a starting point? Borrow one of these and
            edit it.
          </p>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => openAddModal()}>
            <Plus size={16} /> Add the first plan
          </button>
          <div className="empty-ideas">
            <span>Try one:</span>
            {SUGGESTED_TASKS.slice(0, 3).map((suggestion) => (
              <button
                key={suggestion.id}
                type="button"
                className="idea-chip"
                onClick={() => openAddModal(suggestion)}
              >
                {suggestion.title}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <section className="card milestones-card">
          <div className="milestones-list">
            {state.milestones.map((milestone, index) => {
              const isNext = !milestone.done && nextMilestone?.id === milestone.id;
              const isLast = index === state.milestones.length - 1;
              const itemBusy = busy?.id === milestone.id;
              const timing = getPlanTiming(milestone, todayKey);
              const hasDates = Boolean(milestone.startDate || milestone.targetDate);
              return (
                <article
                  key={milestone.id}
                  className={`milestone-item ${milestone.done ? 'is-done' : ''} ${
                    milestone.active ? 'is-active' : ''
                  } ${isNext ? 'is-next' : ''}`}
                >
                  <div className="milestone-rail" aria-hidden="true">
                    <span className="milestone-node">
                      {milestone.done ? <Check size={15} /> : String(index + 1).padStart(2, '0')}
                    </span>
                    {!isLast ? <span className="milestone-stem" /> : null}
                  </div>
                  <div className="milestone-content">
                    <div className="milestone-head">
                      <div>
                        <div className="eyebrow">
                          {milestone.done
                            ? 'TICKED OFF'
                            : milestone.active
                              ? 'ACTIVE ON OUR DAY'
                              : isNext
                                ? 'NEXT UP'
                                : 'UP AHEAD'}
                        </div>
                        <h3>{milestone.title}</h3>
                      </div>
                      <div className="milestone-head-tags">
                        {milestone.active && !milestone.done ? (
                          <span className="pill pill--gold">
                            <Pin size={12} /> On Our day
                          </span>
                        ) : null}
                        {milestone.done && milestone.date ? (
                          <span className="pill pill--teal">
                            <CheckCircle2 size={12} /> {formatDateKeyMedium(milestone.date)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {milestone.description ? (
                      <p className="milestone-desc">{milestone.description}</p>
                    ) : null}
                    {!milestone.done && hasDates ? (
                      <p className="milestone-timing">
                        <Pin size={13} /> {timing.summary}
                      </p>
                    ) : null}
                    {milestone.done && milestone.note ? (
                      <p className="milestone-note">“{milestone.note}”</p>
                    ) : null}
                    <div className="milestone-actions">
                      {milestone.done ? (
                        <>
                          <button
                            type="button"
                            className="text-btn"
                            onClick={() => openEditModal(milestone)}
                          >
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="text-btn text-btn--muted"
                            onClick={() => void reopenMilestone(milestone)}
                            disabled={itemBusy}
                          >
                            <Undo2 size={13} />
                            {itemBusy && busy?.action === 'reopen' ? 'Reopening…' : 'Reopen'}
                          </button>
                          <button
                            type="button"
                            className="text-btn text-btn--danger"
                            onClick={() => void removeMilestone(milestone)}
                            disabled={itemBusy}
                          >
                            <Trash2 size={13} />
                            {itemBusy && busy?.action === 'remove' ? 'Removing…' : 'Remove'}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`btn btn--sm ${
                              milestone.active ? 'btn--gold' : isNext ? 'btn--primary' : 'btn--ghost'
                            }`}
                            onClick={() => void toggleActive(milestone)}
                            disabled={itemBusy}
                          >
                            <Pin size={14} />
                            {itemBusy && busy?.action === 'pin'
                              ? 'Saving…'
                              : milestone.active
                                ? 'Unpin from Our day'
                                : 'Pin to Our day'}
                          </button>
                          <button
                            type="button"
                            className={`btn btn--sm ${isNext ? 'btn--primary' : 'btn--ghost'}`}
                            onClick={() => openTickModal(milestone)}
                          >
                            <Check size={14} /> Tick it off
                          </button>
                          <button
                            type="button"
                            className="text-btn"
                            onClick={() => openEditModal(milestone)}
                          >
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="text-btn text-btn--danger"
                            onClick={() => void removeMilestone(milestone)}
                            disabled={itemBusy}
                          >
                            <Trash2 size={13} />
                            {itemBusy && busy?.action === 'remove' ? 'Removing…' : 'Remove'}
                          </button>
                        </>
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
                  With both dates set, Our day shows <strong>Day X of Y</strong> and a countdown.
                </p>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={activeValue}
                    onChange={(event) => setActiveValue(event.target.checked)}
                  />
                  <span>
                    <strong>Pin this plan to Our day</strong>
                    <small>Show its duration counter on the home page.</small>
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
                  <Sprout size={13} /> This also adds (or updates) a dated entry in your Evidence
                  Garden.
                </p>
              </>
            ) : null}

            {isAdd ? (
              <div className="task-ideas">
                <span className="field-label">Need an idea? Borrow one — edit it after.</span>
                <div className="task-suggestion-list">
                  {SUGGESTED_TASKS.map((suggestion) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      className={`task-suggestion ${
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
                      <strong>{suggestion.title}</strong>
                      <span>{suggestion.description}</span>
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
              <span />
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
