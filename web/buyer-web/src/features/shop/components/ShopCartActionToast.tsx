import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './ShopCartActionToast.css';

type Props = {
  message: string | null;
  showLogin?: boolean;
  onDismiss: () => void;
};

function LoginIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M8 11V8a4 4 0 0 1 8 0v3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <rect x="5" y="11" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="12" cy="15.5" r="1.25" fill="currentColor" />
    </svg>
  );
}

function TownIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle cx="12" cy="10" r="2.25" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

export function ShopCartActionToast({ message, showLogin, onDismiss }: Props) {
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(id);
  }, [message, onDismiss]);

  if (!message) return null;

  const variant = showLogin ? 'login' : 'town';

  return (
    <div className="shop-cart-toast-wrap" role="status" aria-live="polite">
      <div className={`shop-cart-toast shop-cart-toast--${variant}`}>
        <div className="shop-cart-toast__icon">{showLogin ? <LoginIcon /> : <TownIcon />}</div>
        <span className="shop-cart-toast__text">{message}</span>
        {showLogin ? (
          <Link to="/login" className="shop-cart-toast__login" onClick={onDismiss}>
            Sign in
          </Link>
        ) : null}
        <button type="button" className="shop-cart-toast__close" aria-label="Dismiss" onClick={onDismiss}>
          ×
        </button>
      </div>
    </div>
  );
}