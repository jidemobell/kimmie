import { useEffect, useState } from 'react';
import { Bell, Check, Clock3, Copy, Download, LogOut, QrCode, Smartphone, Sparkles, Users } from 'lucide-react';
import type { MemberId, SpaceState } from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { minutesToTimeInput, timeInputToMinutes } from '../lib/time';
import { deviceLinkFor } from '../lib/deviceLink';
import {
  disablePush,
  enablePush,
  getExistingPushSubscription,
  pushPermission,
  type PushPermission,
} from '../lib/push';
import { Avatar } from './Brand';
import { Modal } from './Modal';

type PushUiState = PushPermission | 'off' | 'on' | 'checking';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  state: SpaceState;
  activeToken: string;
  activeMember: MemberId;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onOpenInvite: () => void;
  onLeaveDevice: () => void;
  canInstall: boolean;
  installed: boolean;
  onInstall: () => void | Promise<void>;
}

export function SettingsModal({
  open,
  onClose,
  state,
  activeToken,
  activeMember,
  onState,
  onNotify,
  onOpenInvite,
  onLeaveDevice,
  canInstall,
  installed,
  onInstall,
}: SettingsModalProps) {
  const [dublinName, setDublinName] = useState('');
  const [dublinStart, setDublinStart] = useState('07:00');
  const [dublinEnd, setDublinEnd] = useState('23:00');
  const [hkName, setHkName] = useState('');
  const [hkStart, setHkStart] = useState('07:00');
  const [hkEnd, setHkEnd] = useState('23:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pushUi, setPushUi] = useState<PushUiState>('checking');
  const [pushBusy, setPushBusy] = useState<'enable' | 'disable' | 'test' | 'nudge' | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const { dublin, hongKong } = state.members;
    setDublinName(dublin.name);
    setDublinStart(minutesToTimeInput(dublin.awakeStart));
    setDublinEnd(minutesToTimeInput(dublin.awakeEnd));
    setHkName(hongKong.name);
    setHkStart(minutesToTimeInput(hongKong.awakeStart));
    setHkEnd(minutesToTimeInput(hongKong.awakeEnd));
    setBusy(false);
    setError('');
    setPushBusy(null);

    let cancelled = false;
    const permission = pushPermission();
    if (permission === 'unsupported') {
      setPushUi('unsupported');
    } else if (permission === 'denied') {
      setPushUi('denied');
    } else {
      setPushUi('checking');
      void getExistingPushSubscription()
        .then((subscription) => {
          if (cancelled) {
            return;
          }
          setPushUi(subscription && permission === 'granted' ? 'on' : 'off');
        })
        .catch(() => {
          if (!cancelled) {
            setPushUi('off');
          }
        });
    }

    // Only refresh the form when the dialog opens, not on background polls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => {
      cancelled = true;
    };
  }, [open]);

  const partnerId: MemberId = activeMember === 'dublin' ? 'hongKong' : 'dublin';
  const partnerName = state.members[partnerId].name;
  const joinedBoth = state.joinedMembers.length >= 2;

  const handleSave = async () => {
    const cleanDublinName = dublinName.trim();
    const cleanHkName = hkName.trim();
    if (!cleanDublinName || !cleanHkName) {
      setError('Both of you need a name.');
      return;
    }
    if (cleanDublinName.length > 40 || cleanHkName.length > 40) {
      setError('Keep each name under 40 characters.');
      return;
    }
    const dublinStartMin = timeInputToMinutes(dublinStart);
    const dublinEndMin = timeInputToMinutes(dublinEnd);
    const hkStartMin = timeInputToMinutes(hkStart);
    const hkEndMin = timeInputToMinutes(hkEnd);
    const windows: [string, number | null, number | null][] = [
      ['Dublin', dublinStartMin, dublinEndMin],
      ['Hong Kong', hkStartMin, hkEndMin],
    ];
    for (const [city, start, end] of windows) {
      if (start === null || end === null) {
        setError(`Enter both awake hours for ${city}.`);
        return;
      }
      if (end - start < 30) {
        setError(`${city}’s awake window needs to be at least 30 minutes.`);
        return;
      }
      if (start % 15 !== 0 || end % 15 !== 0) {
        setError(`Use 15-minute steps for ${city}’s awake hours.`);
        return;
      }
    }

    setBusy(true);
    setError('');
    try {
      const nextState = await api.updateSpace(activeToken, {
        members: {
          dublin: {
            name: cleanDublinName,
            awakeStart: dublinStartMin as number,
            awakeEnd: dublinEndMin as number,
          },
          hongKong: {
            name: cleanHkName,
            awakeStart: hkStartMin as number,
            awakeEnd: hkEndMin as number,
          },
        },
      });
      onState(nextState);
      onNotify('Settings saved.');
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  const copyDeviceLink = async () => {
    const link = deviceLinkFor(activeMember, activeToken);
    try {
      await navigator.clipboard.writeText(link);
      onNotify('Device link copied — open it in your other browser. Keep it private.');
    } catch {
      window.prompt('Copy this device link and open it in your other browser:', link);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy('enable');
    try {
      const result = await enablePush(activeToken);
      if (result.ok) {
        setPushUi('on');
        onNotify(result.message);
      } else {
        onNotify(result.message, 'error');
        setPushUi(pushPermission() === 'denied' ? 'denied' : 'off');
      }
    } catch (caught) {
      onNotify(caught instanceof ApiError ? caught.message : 'Could not turn on notifications.', 'error');
    } finally {
      setPushBusy(null);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy('disable');
    try {
      await disablePush(activeToken);
      setPushUi('off');
      onNotify('Notifications are off for this device.');
    } catch (caught) {
      onNotify(caught instanceof ApiError ? caught.message : 'Could not turn off notifications.', 'error');
    } finally {
      setPushBusy(null);
    }
  };

  const handleTestPush = async () => {
    setPushBusy('test');
    try {
      await api.sendTestPush(activeToken);
      onNotify('Test notification sent — check your notification shade.');
    } catch (caught) {
      onNotify(caught instanceof ApiError ? caught.message : 'Could not send a test notification.', 'error');
    } finally {
      setPushBusy(null);
    }
  };

  const handleNudge = async () => {
    setPushBusy('nudge');
    try {
      await api.nudgePartner(activeToken);
      onNotify(`Nudge sent to ${partnerName}’s phone.`);
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not send the nudge.',
        'error',
      );
    } finally {
      setPushBusy(null);
    }
  };

  const handleLeave = () => {
    const confirmed = window.confirm(
      'Leave Kimmie on this device? Your shared space stays on the server, but this device will forget its session.',
    );
    if (confirmed) {
      onLeaveDevice();
    }
  };

  const renderHoursRow = (
    member: MemberId,
    name: string,
    city: string,
    start: string,
    end: string,
    setStart: (value: string) => void,
    setEnd: (value: string) => void,
  ) => (
    <div className="hours-row">
      <div className="hours-person">
        <Avatar member={member} name={name} size="sm" />
        <div>
          <strong>{name.trim() || (member === 'dublin' ? 'Dublin' : 'Hong Kong')}</strong>
          <span>{city} time</span>
        </div>
      </div>
      <div className="hours-inputs">
        <input
          type="time"
          step={900}
          value={start}
          onChange={(event) => {
            setStart(event.target.value);
            if (error) {
              setError('');
            }
          }}
          aria-label={`${city} awake from`}
        />
        <span>to</span>
        <input
          type="time"
          step={900}
          value={end}
          onChange={(event) => {
            setEnd(event.target.value);
            if (error) {
              setError('');
            }
          }}
          aria-label={`${city} awake until`}
        />
      </div>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} eyebrow="YOUR SPACE" title="Settings" size="lg">
      <div className="settings-stack">
        {state.isDemo ? (
          <div className="settings-demo-banner">
            <span className="settings-demo-icon">
              <Sparkles size={16} />
            </span>
            <div>
              <strong>Preview mode</strong>
              <span>
                You’re exploring sample data. Switch between Jide and Kimmy in the top bar to try
                both sides of the relay.
              </span>
            </div>
          </div>
        ) : null}

        <section className="settings-section">
          <div className="settings-section-head">
            <h3>Your names</h3>
            <p>They show up on the clocks, the relay and the evidence index.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label-avatar">
                <Avatar member="dublin" name={dublinName || 'Jide'} size="sm" /> In Dublin
              </span>
              <input
                type="text"
                value={dublinName}
                onChange={(event) => setDublinName(event.target.value.slice(0, 40))}
                maxLength={40}
                placeholder="Jide"
              />
            </label>
            <label className="field">
              <span className="field-label-avatar">
                <Avatar member="hongKong" name={hkName || 'Kimmy'} size="sm" /> In Hong Kong
              </span>
              <input
                type="text"
                value={hkName}
                onChange={(event) => setHkName(event.target.value.slice(0, 40))}
                maxLength={40}
                placeholder="Kimmy"
              />
            </label>
          </div>
        </section>

        <section className="settings-section">
          <div className="settings-section-head">
            <h3>
              <Clock3 size={16} /> Awake hours
            </h3>
            <p>
              Rough windows only. The overlap chart hides the rest, so it’s easier to spot a little
              shared time across the time apart.
            </p>
          </div>
          <div className="hours-grid">
            {renderHoursRow(
              'dublin',
              dublinName,
              'Dublin',
              dublinStart,
              dublinEnd,
              setDublinStart,
              setDublinEnd,
            )}
            {renderHoursRow(
              'hongKong',
              hkName,
              'Hong Kong',
              hkStart,
              hkEnd,
              setHkStart,
              setHkEnd,
            )}
          </div>
          <p className="fine-print">
            At least 30 minutes, in 15-minute steps. These hours don’t leave the space.
          </p>
        </section>

        <section className="settings-section">
          <div className="settings-section-head">
            <h3>
              <Users size={16} /> Your space
            </h3>
            <p>
              {state.isDemo
                ? 'Preview spaces are just for exploring. Create a real space to get an invite code for your partner.'
                : joinedBoth
                  ? 'You’re both in. This space is visible only to the two of you.'
                  : `Waiting for ${partnerName} to join with the invite code.`}
            </p>
          </div>

          {state.isDemo ? (
            <div className="settings-preview-note">
              <span className="pill pill--soft">Preview</span>
              <span>Nothing here is shared with a real partner yet.</span>
            </div>
          ) : (
            <>
              <div className="settings-invite-card">
                <div>
                  <span className="field-label">Invite code</span>
                  <strong className="settings-code">{state.inviteCode}</strong>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={onOpenInvite}
                >
                  <QrCode size={16} /> Show QR & link
                </button>
              </div>
              <div className={`join-state ${joinedBoth ? 'is-joined' : ''}`}>
                {joinedBoth ? (
                  <>
                    <Check size={14} /> Both of you are in the space.
                  </>
                ) : (
                  <>
                    <span className="waiting-dot" /> {partnerName} hasn’t joined yet.
                  </>
                )}
              </div>
              {joinedBoth ? (
                <div className="settings-device-link">
                  <div>
                    <span className="field-label">Use on another device</span>
                    <p className="fine-print">
                      Copy a private link and open it in the other browser to use this same space
                      there. It signs in as you — keep it to yourself.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => void copyDeviceLink()}
                  >
                    <Copy size={15} /> Copy device link
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="settings-section">
          <div className="settings-section-head">
            <h3>
              <Bell size={16} /> Notifications
            </h3>
            <p>
              Push notifications when the other person adds a plan, ticks one off, adds a memory or
              sets Days to Hug. Each phone turns this on for itself.
            </p>
          </div>
          {pushUi === 'checking' ? <p className="install-help">Checking this device…</p> : null}
          {pushUi === 'unsupported' ? (
            <p className="install-help">
              This browser doesn’t support push notifications. On iPhone, open Kimmie from your Home
              Screen (iOS 16.4+).
            </p>
          ) : null}
          {pushUi === 'denied' ? (
            <p className="install-help">
              Notifications are blocked for Kimmie. Allow them in this phone’s or browser’s settings,
              then reopen Kimmie.
            </p>
          ) : null}
          {pushUi === 'off' ? (
            <button
              type="button"
              className="btn btn--primary btn--sm install-btn"
              onClick={() => void handleEnablePush()}
              disabled={pushBusy !== null}
            >
              <Bell size={15} /> {pushBusy === 'enable' ? 'Turning on…' : 'Enable notifications'}
            </button>
          ) : null}
          {pushUi === 'on' ? (
            <>
              <div className="install-state is-installed">
                <Check size={14} /> Notifications are on for this device.
              </div>
              <div className="push-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void handleTestPush()}
                  disabled={pushBusy !== null}
                >
                  {pushBusy === 'test' ? 'Sending…' : 'Send a test'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void handleDisablePush()}
                  disabled={pushBusy !== null}
                >
                  {pushBusy === 'disable' ? 'Turning off…' : 'Turn off on this device'}
                </button>
              </div>
            </>
          ) : null}
          {joinedBoth ? (
            <div className="push-nudge">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => void handleNudge()}
                disabled={pushBusy !== null}
              >
                <Bell size={15} />{' '}
                {pushBusy === 'nudge' ? 'Nudging…' : `Nudge ${partnerName}’s phone`}
              </button>
              <p className="fine-print">
                Sends a gentle “open Kimmie — there’s something new for us” notification. It only
                arrives if {partnerName} has turned on notifications in the latest Kimmie.
              </p>
            </div>
          ) : null}
          <p className="fine-print">
            On iPhone, notifications only work from the Home Screen app. Your own actions never ping
            you — notifications go to the other person. Pushes don’t install app updates; Kimmie
            updates itself once it’s on a build that supports auto-updates.
          </p>
        </section>

        <section className="settings-section">
          <div className="settings-section-head">
            <h3>
              <Smartphone size={16} /> On your phone
            </h3>
            <p>
              Kimmie is a PWA. Install it once for a full-screen app icon and a last-synced
              snapshot when the signal drops.
            </p>
          </div>
          {installed ? (
            <div className="install-state is-installed">
              <Check size={14} /> Kimmie is installed on this device.
            </div>
          ) : canInstall ? (
            <button
              type="button"
              className="btn btn--primary btn--sm install-btn"
              onClick={() => void onInstall()}
            >
              <Download size={15} /> Install Kimmie on this phone
            </button>
          ) : (
            <p className="install-help">
              Open Kimmie in Safari or Chrome, then choose <strong>Add to Home Screen</strong>. On
              iPhone: <strong>Share → Add to Home Screen</strong>. On Android: menu{' '}
              <strong>⋮ → Install app</strong>.
            </p>
          )}
        </section>

        <section className="settings-section settings-section--device">
          <div className="settings-section-head">
            <h3>
              <LogOut size={16} /> This device
            </h3>
            <p>
              Clears the saved session on this device. The shared space stays on the server, and the
              other person is unaffected.
            </p>
          </div>
          <button type="button" className="text-btn text-btn--danger" onClick={handleLeave}>
            <LogOut size={15} /> Leave this device
          </button>
        </section>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="form-actions settings-actions">
          <span />
          <div className="form-actions-right">
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={() => void handleSave()} disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
