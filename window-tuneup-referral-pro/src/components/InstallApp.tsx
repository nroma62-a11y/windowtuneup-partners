import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const DISMISS_KEY = 'wtu-install-dismissed';

function dismissedBefore() { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } }
function remember() { try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* storage blocked */ } }

/** "Add to home screen" banner: Android/Chrome uses the install prompt, iPhone gets the Share → Add to Home Screen hint. */
export default function InstallApp() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [hidden, setHidden] = useState(dismissedBefore);
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (hidden || standalone || (!evt && !ios)) return null;
  const close = () => { remember(); setHidden(true); };

  return (
    <div className="no-print mb-6 flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
      <Smartphone className="mt-0.5 shrink-0" size={20} />
      <div className="flex-1">
        <p className="font-semibold">Put Referral Pro on your home screen</p>
        {evt
          ? <p className="mt-1">Send a referral in two taps, right from the driveway.</p>
          : <p className="mt-1">In Safari, tap the Share button, then <b>Add to Home Screen</b>.</p>}
        {evt && <button className="btn-primary mt-3 !py-2 text-xs" onClick={async () => { await evt.prompt(); await evt.userChoice.catch(() => null); setEvt(null); close(); }}>Install app</button>}
      </div>
      <button aria-label="Dismiss" className="rounded-lg p-1 hover:bg-blue-100" onClick={close}><X size={16} /></button>
    </div>
  );
}
