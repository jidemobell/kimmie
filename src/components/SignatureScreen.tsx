import { useState } from 'react';
import { Copy, Download, PenLine, Trash2 } from 'lucide-react';
import { MEMBER_IDS, type MemberId, type SpaceState } from '../../shared/types';
import api, { ApiError } from '../lib/api';
import { formatDateKeyMedium, localDateKey } from '../lib/time';
import { Avatar } from './Brand';
import { SignaturePad } from './SignaturePad';

interface SignatureScreenProps {
  state: SpaceState;
  activeMember: MemberId;
  token: string;
  onState: (state: SpaceState) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function signatureFilename(name: string, member: MemberId): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || member}-signature.png`;
}

export function SignatureScreen({
  state,
  activeMember,
  token,
  onState,
  onNotify,
}: SignatureScreenProps) {
  const [padOpen, setPadOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<MemberId | null>(null);
  const [copying, setCopying] = useState<MemberId | null>(null);

  const signatures = state.memberSignatures ?? { dublin: null, hongKong: null };

  const handleSave = async (png: Blob) => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      const next = await api.saveMemberSignature(
        token,
        activeMember,
        png,
        signatureFilename(state.members[activeMember].name, activeMember),
      );
      onState(next);
      setPadOpen(false);
      onNotify('Your signature is saved.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not save your signature.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (member: MemberId) => {
    if (!window.confirm('Remove your signature? You can always sign again.')) {
      return;
    }
    setRemoving(member);
    try {
      const next = await api.removeMemberSignature(token, member);
      onState(next);
      onNotify('Your signature was removed.');
    } catch (caught) {
      onNotify(
        caught instanceof ApiError ? caught.message : 'Could not remove the signature.',
        'error',
      );
    } finally {
      setRemoving(null);
    }
  };

  const handleCopy = async (member: MemberId) => {
    const signature = signatures[member];
    if (!signature || copying) {
      return;
    }
    setCopying(member);
    try {
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        throw new Error('unsupported');
      }
      const response = await fetch(api.memberSignatureUrl(token, member, signature.updatedAt), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error('fetch');
      }
      const blob = await response.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      onNotify(
        `${state.members[member].name}’s signature copied — paste it into your document.`,
      );
    } catch {
      onNotify('Copying isn’t available in this browser — download the PNG instead.', 'error');
    } finally {
      setCopying(null);
    }
  };

  return (
    <div className="page signature-page">
      <header className="page-head page-head--simple">
        <div className="home-head-copy">
          <div className="eyebrow">OUR SIGNATURES</div>
          <h1>Signed by hand.</h1>
          <p className="lede signature-lede">
            Sign with your finger or Apple Pencil on your phone or tablet. Kimmie keeps each
            signature privately for you both, on a transparent background — ready for forms and
            PDFs.
          </p>
        </div>
        <span className="head-avatar head-avatar--teal" aria-hidden="true">
          <PenLine size={24} />
        </span>
      </header>

      <section className="signature-grid" aria-label="Signatures">
        {MEMBER_IDS.map((member) => {
          const profile = state.members[member];
          const signature = signatures[member];
          const isOwn = member === activeMember;
          const isRemoving = removing === member;
          const isCopying = copying === member;

          return (
            <article
              key={member}
              className={`card signature-card${isOwn ? ' is-own' : ''}`}
              aria-label={isOwn ? 'Your signature' : `${profile.name}’s signature`}
            >
              <header className="signature-card-head">
                <Avatar member={member} name={profile.name} size="md" />
                <div className="signature-card-who">
                  <strong>{profile.name}</strong>
                  <span>{isOwn ? 'Your signature' : `${profile.name}’s signature`}</span>
                </div>
                <span className={`pill ${signature ? 'pill--gold' : 'pill--soft'}`}>
                  {signature ? 'Signed' : 'Not yet'}
                </span>
              </header>

              <div className={`signature-frame${signature ? '' : ' is-empty'}`}>
                {signature ? (
                  <img
                    src={api.memberSignatureUrl(token, member, signature.updatedAt)}
                    alt={`${profile.name}’s signature`}
                  />
                ) : (
                  <div className="signature-empty">
                    <PenLine size={22} aria-hidden="true" />
                    {isOwn ? (
                      <>
                        <strong>No signature yet</strong>
                        <span>Open the pad and sign with your finger — it takes a few seconds.</span>
                      </>
                    ) : (
                      <>
                        <strong>Waiting for {profile.name}</strong>
                        <span>As soon as {profile.name} signs, you can grab it right here.</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {signature ? (
                <p className="signature-saved-note">
                  Signed{' '}
                  {formatDateKeyMedium(
                    localDateKey(new Date(signature.updatedAt), profile.timeZone),
                  )}
                </p>
              ) : null}

              <div className="signature-actions">
                {isOwn ? (
                  signature ? (
                    <>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => setPadOpen(true)}
                      >
                        <PenLine size={15} /> Sign again
                      </button>
                      <a
                        className="btn btn--ghost btn--sm"
                        href={api.memberSignatureDownloadUrl(token, member, signature.updatedAt)}
                        download={signatureFilename(profile.name, member)}
                      >
                        <Download size={15} /> Download PNG
                      </a>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => void handleCopy(member)}
                        disabled={isCopying}
                      >
                        <Copy size={15} /> {isCopying ? 'Copying…' : 'Copy image'}
                      </button>
                      <button
                        type="button"
                        className="text-btn text-btn--danger"
                        onClick={() => void handleRemove(member)}
                        disabled={isRemoving}
                      >
                        <Trash2 size={14} /> {isRemoving ? 'Removing…' : 'Remove'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => setPadOpen(true)}
                    >
                      <PenLine size={16} /> Sign your name
                    </button>
                  )
                ) : signature ? (
                  <>
                    <a
                      className="btn btn--primary btn--sm"
                      href={api.memberSignatureDownloadUrl(token, member, signature.updatedAt)}
                      download={signatureFilename(profile.name, member)}
                    >
                      <Download size={15} /> Download PNG
                    </a>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => void handleCopy(member)}
                      disabled={isCopying}
                    >
                      <Copy size={15} /> {isCopying ? 'Copying…' : 'Copy image'}
                    </button>
                  </>
                ) : (
                  <p className="signature-waiting">
                    Once {profile.name} signs on their phone, it will appear here to download.
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <section className="card signature-guide">
        <div className="signature-guide-head">
          <h3>From Kimmie to Preview</h3>
          <p>Every signature is a high-resolution PNG with a transparent background.</p>
        </div>
        <ol className="signature-steps">
          <li>
            <span>1</span>
            <p>
              <strong>Download the PNG</strong> on your Mac and open the document in Preview.
            </p>
          </li>
          <li>
            <span>2</span>
            <p>
              <strong>Drag the PNG onto the page</strong> — or copy the image from Kimmie and paste
              it into your document.
            </p>
          </li>
          <li>
            <span>3</span>
            <p>
              <strong>Resize and place it</strong> on the signature line. Only the ink is opaque,
              so the page shows through cleanly.
            </p>
          </li>
        </ol>
      </section>

      <SignaturePad
        open={padOpen}
        memberName={state.members[activeMember].name}
        saving={saving}
        onClose={() => {
          if (!saving) {
            setPadOpen(false);
          }
        }}
        onSave={(png) => void handleSave(png)}
      />
    </div>
  );
}
