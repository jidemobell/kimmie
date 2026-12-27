import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Download,
  FileText,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Plane,
  Plus,
  Printer,
  Receipt,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import {
  EVIDENCE_TYPE_LABELS,
  EVIDENCE_TYPE_OPTIONS,
  type EvidenceItem,
  type EvidenceType,
  type ManualEvidenceType,
  type MemberId,
  type SpaceState,
} from '../../shared/types';
import api, { ApiError } from '../lib/api';
import {
  formatDateKeyLong,
  formatDateKeyMedium,
  formatDatePartsForBadge,
  localDateKey,
} from '../lib/time';
import { Modal } from './Modal';

interface EvidenceScreenProps {
  state: SpaceState;
  now: Date;
  activeMember: MemberId;
  token: string;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const TYPE_ICONS: Record<EvidenceType, typeof MapPin> = {
  visit: MapPin,
  flight: Plane,
  photo: Camera,
  receipt: Receipt,
  chat: MessageSquare,
  matchmaker: Heart,
  milestone: Flag,
  other: FileText,
};

const FILTER_ORDER: EvidenceType[] = [
  'visit',
  'flight',
  'photo',
  'receipt',
  'chat',
  'matchmaker',
  'milestone',
  'other',
];


const KIMMIE_PRINT_LOGO = `
<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kimmie">
  <defs>
    <radialGradient id="kpdf-bg" cx="80%" cy="12%" r="95%">
      <stop offset="0%" stop-color="#6D1342"/>
      <stop offset="55%" stop-color="#4A0727"/>
      <stop offset="100%" stop-color="#35051D"/>
    </radialGradient>
    <linearGradient id="kpdf-peach" x1="70" y1="132" x2="286" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F2B49E"/>
      <stop offset="100%" stop-color="#D4856A"/>
    </linearGradient>
    <linearGradient id="kpdf-pink" x1="226" y1="132" x2="442" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F8A4BF"/>
      <stop offset="100%" stop-color="#F06292"/>
    </linearGradient>
    <linearGradient id="kpdf-heart" x1="256" y1="200" x2="256" y2="312" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#FFE4E6"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="118" fill="url(#kpdf-bg)"/>
  <circle cx="188" cy="256" r="98" fill="none" stroke="url(#kpdf-peach)" stroke-width="40"/>
  <circle cx="324" cy="256" r="98" fill="none" stroke="url(#kpdf-pink)" stroke-width="40"/>
  <path d="M280.1 289.5A98 98 0 0 1 213.4 350.7" fill="none" stroke="#D4856A" stroke-width="40" stroke-linecap="round"/>
  <path d="M256 308C242 294 206 269 206 239C206 220 221 205 239 205C246 205 253 208 256 214C259 208 266 205 273 205C291 205 306 220 306 239C306 269 270 294 256 308Z" fill="url(#kpdf-heart)"/>
</svg>`;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function EvidenceScreen({
  state,
  now,
  activeMember,
  token,
  onState,
  onNotify,
}: EvidenceScreenProps) {
  const todayKey = localDateKey(now, state.members[activeMember].timeZone);
  const [filter, setFilter] = useState<'all' | EvidenceType>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [type, setType] = useState<ManualEvidenceType>('visit');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey);
  const [note, setNote] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: state.evidence.length };
    for (const item of state.evidence) {
      result[item.type] = (result[item.type] ?? 0) + 1;
    }
    return result;
  }, [state.evidence]);

  const filtered = useMemo(
    () => (filter === 'all' ? state.evidence : state.evidence.filter((item) => item.type === filter)),
    [filter, state.evidence],
  );

  const openAddModal = () => {
    setType('visit');
    setTitle('');
    setDate(todayKey);
    setNote('');
    setImageFile(null);
    setImagePreview(null);
    setFormError('');
    setAddOpen(true);
  };

  const closeAddModal = () => {
    if (submitting) {
      return;
    }
    setAddOpen(false);
    setImageFile(null);
    setImagePreview(null);
    setFormError('');
  };

  const chooseImage = (file: File | null) => {
    if (!file) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setFormError('Please choose an image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setFormError('Keep images under 8 MB so the garden stays light.');
      return;
    }
    if (formError) {
      setFormError('');
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const submitMemory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setFormError('Give this memory a title.');
      return;
    }
    if (!date) {
      setFormError('Choose a date for this memory.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const nextState = await api.createEvidence(token, {
        type,
        title: title.trim(),
        date,
        note: note.trim(),
        image: imageFile,
      });
      onState(nextState);
      setAddOpen(false);
      setImageFile(null);
      setImagePreview(null);
      onNotify('Memory added to the garden.');
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : 'Could not add this memory.');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteMemory = async (item: EvidenceItem) => {
    if (item.source === 'milestone') {
      onNotify('Reopen the step on the Hug List to remove this entry.', 'error');
      return;
    }
    if (!window.confirm(`Remove “${item.title}” from the Evidence Garden?`)) {
      return;
    }
    setDeletingId(item.id);
    try {
      const nextState = await api.deleteEvidence(token, item.id);
      onState(nextState);
      onNotify('Memory removed.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not remove this memory.',
        'error',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const downloadIndex = () => {
    const payload = {
      app: 'Kimmie',
      exportKind: 'evidence-index',
      exportedAt: new Date().toISOString(),
      couple: {
        dublin: state.members.dublin.name,
        hongKong: state.members.hongKong.name,
      },
      nextVisit: state.nextVisit,
      milestones: state.milestones,
      evidence: state.evidence,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kimmie-evidence-index-${todayKey}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify('Evidence index downloaded.');
  };

  const openPrintPack = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      onNotify('Your browser blocked the print window. Allow pop-ups and try again.', 'error');
      return;
    }
    printWindow.opener = null;

    const generated = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date());
    const chronological = [...state.evidence].sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
    );
    const doneMilestones = state.milestones.filter((milestone) => milestone.done).length;
    const milestoneRows = state.milestones
      .map(
        (milestone) => `
          <tr>
            <td>${milestone.done ? 'Ticked off' : 'Up ahead'}</td>
            <td><strong>${escapeHtml(milestone.title)}</strong></td>
            <td>${milestone.date ? escapeHtml(formatDateKeyMedium(milestone.date)) : '—'}</td>
            <td>${milestone.note ? escapeHtml(milestone.note) : '—'}</td>
          </tr>`,
      )
      .join('');
    const evidenceRows =
      chronological.length === 0
        ? `<tr><td colspan="5" class="empty-row">No entries yet. Add the first memory in the Evidence Garden.</td></tr>`
        : chronological
            .map(
              (item) => `
                <tr>
                  <td class="nowrap">${escapeHtml(formatDateKeyMedium(item.date))}</td>
                  <td class="nowrap">${escapeHtml(EVIDENCE_TYPE_LABELS[item.type])}</td>
                  <td>
                    <strong>${escapeHtml(item.title)}</strong>
                    ${item.note ? `<div class="cell-note">${escapeHtml(item.note)}</div>` : ''}
                  </td>
                  <td class="nowrap">${escapeHtml(state.members[item.createdBy].name)}</td>
                  <td class="nowrap">${item.hasImage ? 'Photo in app' : '—'}</td>
                </tr>`,
            )
            .join('');

    const demoNotice = state.isDemo
      ? `<div class="notice"><strong>Preview sample data.</strong> This printout is for exploring the layout — it is not a real evidence pack.</div>`
      : '';

    printWindow.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Kimmie — Evidence Index — ${escapeHtml(state.members.dublin.name)} &amp; ${escapeHtml(state.members.hongKong.name)}</title>
<style>
  :root { --ink: #3a142b; --muted: #7f5a71; --line: #f0d4e3; --paper: #fffafd; --gold: #b53b70; --coral: #d4856a; --teal: #f06292; }
  * { box-sizing: border-box; }
  @page { size: A4; margin: 14mm 12mm; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #fff1f7; color: var(--ink); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.5; }
  .sheet { max-width: 920px; margin: 32px auto; background: var(--paper); padding: 48px 54px; box-shadow: 0 16px 50px rgba(74,7,39,.12); }
  .print-actions { max-width: 920px; margin: 20px auto 0; display: flex; justify-content: flex-end; align-items: center; gap: 10px; flex-wrap: wrap; }
  .print-tip { margin-right: auto; color: var(--muted); font-size: 12px; }
  .print-actions button { font: inherit; border: 1px solid var(--ink); background: var(--ink); color: #fff; border-radius: 999px; padding: 9px 18px; cursor: pointer; }
  .print-actions button.secondary { background: transparent; color: var(--ink); }
  .brand { display: flex; align-items: center; gap: 13px; margin-bottom: 26px; }
  .mark { width: 48px; height: 48px; border-radius: 12px; overflow: hidden; flex: none; display: block; background: #4a0727; }
  .mark svg { display: block; width: 100%; height: 100%; }
  .brand-text { display: flex; flex-direction: column; line-height: 1.15; }
  .brand strong { font-family: Georgia, "Times New Roman", serif; font-size: 23px; letter-spacing: -.01em; }
  .brand small { color: var(--muted); font-size: 9.5px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; margin-top: 3px; }
  .eyebrow { color: var(--muted); text-transform: uppercase; letter-spacing: .18em; font-size: 10px; font-weight: 700; }
  h1 { font-family: Georgia, "Times New Roman", serif; font-size: 34px; line-height: 1.12; margin: 8px 0 10px; font-weight: 600; letter-spacing: -.02em; }
  h2 { font-family: Georgia, "Times New Roman", serif; font-size: 20px; margin: 32px 0 10px; }
  .meta { color: var(--muted); font-size: 13px; margin: 0; }
  .notice { border: 1px solid #f6c3d8; background: #ffe9f2; border-radius: 10px; padding: 12px 14px; font-size: 13px; margin: 20px 0 0; }
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 24px; }
  .summary div { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }
  .summary strong { display: block; font-size: 22px; font-family: Georgia, "Times New Roman", serif; }
  .summary span { color: var(--muted); font-size: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 8px; }
  th { text-align: left; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); border-bottom: 1px solid var(--ink); padding: 8px 8px; }
  td { vertical-align: top; border-bottom: 1px solid var(--line); padding: 10px 8px; }
  tr { break-inside: avoid; }
  .nowrap { white-space: nowrap; }
  .cell-note { color: var(--muted); margin-top: 3px; }
  .empty-row { color: var(--muted); text-align: center; padding: 24px; }
  .disclaimer { margin-top: 30px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 11.5px; color: var(--muted); }
  .footer { margin-top: 8px; font-size: 11px; color: var(--muted); }
  @media print {
    body { background: #fff; }
    .print-actions { display: none; }
    .sheet { box-shadow: none; margin: 0; max-width: none; padding: 0; background: #fff; }
  }
</style>
</head>
<body>
  <div class="print-actions">
    <span class="print-tip">Tip: choose “Save as PDF” as the destination to keep a PDF copy.</span>
    <button class="secondary" onclick="window.close()">Close</button>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
  <main class="sheet">
    <div class="brand"><span class="mark">${KIMMIE_PRINT_LOGO}</span><div class="brand-text"><strong>Kimmie</strong><small>the long way home</small></div></div>
    <div class="eyebrow">Relationship evidence index</div>
    <h1>${escapeHtml(state.members.dublin.name)} &amp; ${escapeHtml(state.members.hongKong.name)}</h1>
    <p class="meta">Dublin ↔ Hong Kong · Generated ${escapeHtml(generated)}</p>
    ${demoNotice}
    <div class="summary">
      <div><strong>${state.evidence.length}</strong><span>indexed ${state.evidence.length === 1 ? 'entry' : 'entries'}</span></div>
      <div><strong>${doneMilestones} / ${state.milestones.length}</strong><span>steps ticked off</span></div>
      <div><strong>${state.nextVisit ? escapeHtml(formatDateKeyMedium(state.nextVisit.date)) : '—'}</strong><span>Days to Hug date</span></div>
    </div>

    <h2>The Hug List so far</h2>
    <table>
      <thead><tr><th>Status</th><th>Step</th><th>Date</th><th>Note</th></tr></thead>
      <tbody>${milestoneRows}</tbody>
    </table>

    <h2>Chronological evidence index</h2>
    <table>
      <thead><tr><th>Date</th><th>Type</th><th>Title &amp; details</th><th>Added by</th><th>Attachment</th></tr></thead>
      <tbody>${evidenceRows}</tbody>
    </table>

    <p class="disclaimer">
      This index is an organizer generated by Kimmie. It is not legal advice and does not guarantee any visa outcome.
      Attach original tickets, receipts, certificates, chat exports and photographs separately in the order listed above.
      Keep sensitive originals such as passports and bank statements in a secure vault, and verify every requirement with the relevant immigration authorities or a qualified adviser before filing.
    </p>
    <p class="footer">Generated by Kimmie · ${escapeHtml(generated)}</p>
  </main>
</body>
</html>`);
    printWindow.document.close();
    printWindow.focus();
  };

  const presentTypes = FILTER_ORDER.filter((typeKey) => (counts[typeKey] ?? 0) > 0);
  const emptyFilterLabel =
    filter === 'all' ? 'memories' : `${EVIDENCE_TYPE_LABELS[filter].toLowerCase()} entries`;

  return (
    <div className="page evidence-page">
      <header className="page-head page-head--with-action">
        <div>
          <div className="eyebrow">THE EVIDENCE GARDEN</div>
          <h1>Our memories.</h1>
          <p className="page-sub">
            Visits, photos, receipts and milestones — kept together for the visa file.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--sm page-head-action"
          onClick={openAddModal}
        >
          <Plus size={16} /> Add a memory
        </button>
      </header>

      <section className="evidence-toolbar">
        <select
          className="evidence-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value as 'all' | EvidenceType)}
          aria-label="Filter memories"
        >
          <option value="all">All entries ({counts.all ?? 0})</option>
          {presentTypes.map((typeKey) => (
            <option key={typeKey} value={typeKey}>
              {EVIDENCE_TYPE_LABELS[typeKey]} ({counts[typeKey] ?? 0})
            </option>
          ))}
        </select>
        <div className="evidence-actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={downloadIndex}
            aria-label="Export index"
          >
            <Download size={15} /> <span>Export</span>
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={openPrintPack}
            aria-label="Download PDF pack"
          >
            <Printer size={15} /> <span>PDF</span>
          </button>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <span className="empty-icon empty-icon--teal">
            <Sprout size={22} />
          </span>
          <h3>
            {state.evidence.length === 0 ? 'Nothing here yet.' : `No ${emptyFilterLabel} yet.`}
          </h3>
          <p>
            {state.evidence.length === 0
              ? 'Add a visit, a photo, a receipt or a milestone — future-you will be glad it’s in one place.'
              : 'Switch back to All entries, or add a new memory.'}
          </p>
          <button type="button" className="btn btn--primary btn--sm" onClick={openAddModal}>
            <Plus size={16} /> Add the first memory
          </button>
        </div>
      ) : (
        <section className="evidence-list">
          {filtered.map((item) => {
            const Icon = TYPE_ICONS[item.type];
            const badge = formatDatePartsForBadge(item.date);
            const isMilestone = item.source === 'milestone';
            return (
              <article key={item.id} className={`evidence-item evidence-item--${item.type}`}>
                <div className="evidence-date" aria-label={formatDateKeyLong(item.date)}>
                  <span className="evidence-day">{badge.day}</span>
                  <span className="evidence-month">{badge.month}</span>
                  <span className="evidence-year">{badge.year}</span>
                </div>
                <div className="evidence-content">
                  <div className="evidence-head">
                    <div className="evidence-title-wrap">
                      <span className={`evidence-type-icon evidence-type-icon--${item.type}`}>
                        <Icon size={16} />
                      </span>
                      <div>
                        <h3>{item.title}</h3>
                        <span className="evidence-type-label">
                          {EVIDENCE_TYPE_LABELS[item.type]}
                          {isMilestone ? ' · From the Hug List' : ''}
                        </span>
                      </div>
                    </div>
                    {!isMilestone ? (
                      <button
                        type="button"
                        className="icon-btn icon-btn--subtle"
                        onClick={() => void deleteMemory(item)}
                        disabled={deletingId === item.id}
                        aria-label={`Remove ${item.title}`}
                        title="Remove memory"
                      >
                        <Trash2 size={15} />
                      </button>
                    ) : null}
                  </div>
                  {item.note ? <p className="evidence-text">{item.note}</p> : null}
                  {item.hasImage ? (
                    <a
                      className="evidence-image"
                      href={api.evidenceImageUrl(token, item.id)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open photo attached to ${item.title}`}
                    >
                      <img
                        src={api.evidenceImageUrl(token, item.id)}
                        alt={`Attachment for ${item.title}`}
                        loading="lazy"
                      />
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      )}

      <p className="evidence-disclaimer">
        An organizer, not legal advice. Keep passports, bank statements and other sensitive
        originals in a separate encrypted vault.
      </p>

      <Modal
        open={addOpen}
        onClose={closeAddModal}
        eyebrow="EVIDENCE GARDEN"
        title="Add a memory"
        size="md"
      >
        <form className="form-stack" onSubmit={(event) => void submitMemory(event)}>
          <div className="form-grid">
            <label className="field">
              <span>What is it?</span>
              <select
                value={type}
                onChange={(event) => setType(event.target.value as ManualEvidenceType)}
              >
                {EVIDENCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Date</span>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </label>
          </div>
          <label className="field">
            <span>Title</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value.slice(0, 120))}
              placeholder="First trip to Hong Kong"
              maxLength={120}
              required
            />
          </label>
          <label className="field">
            <span>A few details (optional)</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 1000))}
              placeholder="Flights, hotel, the photograph you both love — anything that helps this memory stand on its own."
              rows={3}
              maxLength={1000}
            />
            <small>{note.length} / 1000</small>
          </label>

          <div className="field">
            <span>Photo (optional)</span>
            {imagePreview ? (
              <div className="image-preview-wrap">
                <img src={imagePreview} alt="Selected attachment preview" className="image-preview" />
                <button
                  type="button"
                  className="icon-btn image-remove"
                  onClick={() => chooseImage(null)}
                  aria-label="Remove selected photo"
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <label className="file-drop">
                <Camera size={18} />
                <span>
                  <strong>Attach a photo</strong>
                  <small>JPG, PNG or WebP · up to 8 MB</small>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => chooseImage(event.target.files?.[0] ?? null)}
                />
              </label>
            )}
          </div>

          {formError ? (
            <p className="form-error" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="form-actions">
            <span />
            <div className="form-actions-right">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeAddModal}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="btn-spinner" /> Adding…
                  </>
                ) : (
                  <>
                    <Plus size={16} /> Add memory
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
