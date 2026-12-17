// Cloudflare Turnstile, the same integration the login and signup pages always
// used (script tag in index.html, site key from VITE_TURNSTILE_SITE_KEY, falling
// back to Cloudflare's always-pass test key). Tokens are single-use, so the
// parent calls ref.reset() after a failed submit.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';

const TurnstileWidget = forwardRef(function TurnstileWidget({ onToken }, ref) {
  const containerRef = useRef(null);
  const widgetId = useRef(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useImperativeHandle(ref, () => ({
    reset() {
      onTokenRef.current?.(null);
      if (window.turnstile && widgetId.current != null) window.turnstile.reset(widgetId.current);
    },
  }), []);

  useEffect(() => {
    const el = containerRef.current;
    const timer = setInterval(() => {
      if (window.turnstile && el) {
        clearInterval(timer);
        widgetId.current = window.turnstile.render(el, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: (token) => onTokenRef.current?.(token),
          'expired-callback': () => onTokenRef.current?.(null),
          theme: 'light',
        });
      }
    }, 100);

    return () => {
      clearInterval(timer);
      if (window.turnstile && widgetId.current != null) {
        try { window.turnstile.remove(widgetId.current); } catch { /* already gone */ }
      }
      widgetId.current = null;
    };
  }, []);

  return <div ref={containerRef} className="flex min-h-[65px] justify-center" />;
});

export default TurnstileWidget;
