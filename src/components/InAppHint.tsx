import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';

export function InAppHint({ onDismiss }: { onDismiss: () => void }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="ios-install-hint ios-install-hint--inapp" role="note">
      <span className="ios-install-icon" aria-hidden="true">
        <ExternalLink size={17} />
      </span>
      <div className="ios-install-copy">
        <strong>Open Kimmie in Safari or Chrome</strong>
        <span>
          This in-app browser can’t add Kimmie to your Home Screen. Tap the <b>•••</b> or{' '}
          <b>Share</b> icon and choose <b>Open in Safari</b> (iPhone) or <b>Open in Chrome</b>{' '}
          (Android) — or copy this link and paste it into your browser.
        </span>
        <button type="button" className="inapp-copy-btn" onClick={() => void copyLink()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
      <button
        type="button"
        className="icon-btn icon-btn--subtle"
        onClick={onDismiss}
        aria-label="Dismiss browser hint"
      >
        <X size={14} />
      </button>
    </div>
  );
}
