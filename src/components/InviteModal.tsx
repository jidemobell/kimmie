import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageCircle, QrCode, Users } from 'lucide-react';
import QRCode from 'qrcode';
import { Modal } from './Modal';

interface InviteModalProps {
  open: boolean;
  onClose: () => void;
  inviteCode: string;
  partnerName: string;
  joinedBoth: boolean;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function InviteModal({
  open,
  onClose,
  inviteCode,
  partnerName,
  joinedBoth,
  onNotify,
}: InviteModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const inviteLink = useMemo(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?invite=${encodeURIComponent(inviteCode)}`;
  }, [inviteCode]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setCopied(null);
    let cancelled = false;
    QRCode.toDataURL(inviteLink, {
      width: 420,
      margin: 1,
      color: { dark: '#4A0727', light: '#FFFAFD' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, inviteLink]);

  const copy = async (value: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
      onNotify(kind === 'code' ? 'Invite code copied.' : 'Invite link copied.');
    } catch {
      onNotify('Could not copy automatically — select the code or link and copy it.', 'error');
    }
  };

  const shareText = `Join me on Kimmie — our little space for the distance. Use invite code ${inviteCode}: ${inviteLink}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <Modal open={open} onClose={onClose} eyebrow="YOUR SPACE" title={`Invite ${partnerName} in`} size="lg">
      {joinedBoth ? (
        <div className="invite-joined">
          <span className="invite-joined-icon">
            <Check size={16} />
          </span>
          <div>
            <strong>You’re both in.</strong>
            <span>
              {partnerName} has joined this space. The invite works only once — to use Kimmie on another device, copy a device link from Settings.
            </span>
          </div>
        </div>
      ) : null}

      <p className="modal-lede">
        Send this link or code to {partnerName}. The link opens the join screen with the code
        already filled in — no account or app store needed.
      </p>

      <div className="invite-layout">
        <div className="invite-qr-card">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code to join with invite code ${inviteCode}`} />
          ) : (
            <div className="invite-qr-placeholder">
              <QrCode size={32} />
              <span>Making your QR code…</span>
            </div>
          )}
          <span className="invite-qr-caption">Scan with a phone camera</span>
        </div>

        <div className="invite-details">
          <div className="invite-code-box">
            <span className="field-label">Invite code</span>
            <strong className="invite-code">{inviteCode}</strong>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => void copy(inviteCode, 'code')}
            >
              {copied === 'code' ? <Check size={15} /> : <Copy size={15} />}
              {copied === 'code' ? 'Copied' : 'Copy code'}
            </button>
          </div>

          <div className="invite-link-box">
            <span className="field-label">Invite link</span>
            <code>{inviteLink}</code>
          </div>

          <div className="invite-actions">
            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={() => void copy(inviteLink, 'link')}
            >
              {copied === 'link' ? <Check size={16} /> : <Copy size={16} />}
              {copied === 'link' ? 'Link copied' : 'Copy invite link'}
            </button>
            <a
              className="btn btn--ghost btn--block"
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={16} /> Share on WhatsApp
            </a>
          </div>
        </div>
      </div>

      <p className="fine-print invite-fine-print">
        <Users size={13} /> Only someone with this code can join. You can find it again in Settings.
      </p>
    </Modal>
  );
}
