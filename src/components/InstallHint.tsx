import { Share, X } from 'lucide-react';

export function InstallHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="ios-install-hint" role="note">
      <span className="ios-install-icon" aria-hidden="true">
        <Share size={17} />
      </span>
      <div className="ios-install-copy">
        <strong>Add Kimmie to your Home Screen</strong>
        <span>
          On iPhone, tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>. It opens like an
          app with the icon and launch screen.
        </span>
      </div>
      <button
        type="button"
        className="icon-btn icon-btn--subtle"
        onClick={onDismiss}
        aria-label="Dismiss Home Screen hint"
      >
        <X size={14} />
      </button>
    </div>
  );
}
