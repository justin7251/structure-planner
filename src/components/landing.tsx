'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  ChartNoAxesColumn,
  LayoutGrid,
  Mail,
  ShieldCheck,
  Timer,
  TriangleAlert,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import {
  sendPasswordReset,
  startEmailSignIn,
  startEmailSignUp,
  startGoogleSignIn,
} from '@/lib/firebase/auth';
import { useAppStore } from '@/store/use-app-store';
import { useAuthStore } from '@/store/use-auth-store';
import { useMounted } from '@/hooks/use-ticker';
import { GoogleMark } from '@/components/google-mark';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Structured.app-style marketing landing: warm pastel palette, rounded
 * type, a living timeline mockup, and honest copy about what the app does.
 * Shown to first-time visitors by the gate in page.tsx; signed-in or
 * returning users never see it.
 */

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
  transition: { duration: 0.55, ease: 'easeOut' as const },
};

/** Fired by the sign-in error card to open + scroll to the email panel. */
const OPEN_EMAIL_EVENT = 'sp:open-email-auth';

// ── login ─────────────────────────────────────────────────────────────────

function useGoogleLogin() {
  const [busy, setBusy] = useState(false);
  const login = async () => {
    if (!isFirebaseConfigured) {
      toast.info('Google sign-in needs a Firebase project', {
        description: 'Open Settings → Account inside the app for the 2-minute setup guide. The planner works without an account.',
        duration: 8000,
      });
      return;
    }
    setBusy(true);
    try {
      const outcome = await startGoogleSignIn();
      if (!outcome) return; // Popup completed; the auth listener opens the app.
      if (outcome.kind === 'redirect') {
        toast('Opening Google sign-in…', { icon: '🔐' });
        return; // page navigates; keep the button busy
      }
      if (outcome.kind === 'error') {
        // Surface persistently on the landing (toast alone is easy to miss).
        useAuthStore
          .getState()
          .setError({ message: outcome.message, hint: outcome.hint, code: outcome.code });
        toast.error(outcome.message, { description: outcome.hint, duration: 12000 });
      }
    } catch {
      // Unexpected throw (config/env problems) — never leave the user
      // staring at a silently unchanged landing page.
      useAuthStore.getState().setError({
        message: "Google sign-in didn't complete.",
        hint: 'Something went wrong starting sign-in — check the Firebase configuration. You can continue without signing in; data stays on this device.',
      });
    } finally {
      setBusy(false);
    }
  };
  return { busy, login };
}

function LoginButton({
  size = 'lg',
  tone = 'primary',
  testid = 'landing-login-btn',
  className,
}: {
  size?: 'lg' | 'md';
  tone?: 'primary' | 'white';
  testid?: string;
  className?: string;
}) {
  const { busy, login } = useGoogleLogin();
  return (
    <button
      onClick={login}
      disabled={busy}
      data-testid={testid}
      className={cn(
        'group inline-flex items-center justify-center gap-2.5 rounded-full font-semibold shadow-lg transition-all active:scale-[0.98] disabled:opacity-70',
        tone === 'primary'
          ? 'bg-primary text-primary-foreground shadow-primary/30 hover:brightness-105'
          : 'bg-background text-foreground shadow-black/10 hover:brightness-105',
        size === 'lg' ? 'h-12 px-7 text-[15px]' : 'h-10 px-5 text-sm',
        className,
      )}
    >
      {busy ? (
        <span
          className={cn(
            'size-4 animate-spin rounded-full border-2',
            'border-current/25 border-t-current',
          )}
          aria-hidden
        />
      ) : (
        <GoogleMark className="size-4 rounded-full bg-white p-[3px]" />
      )}
      {busy ? 'Connecting…' : size === 'md' ? 'Sign in' : 'Continue with Google'}
    </button>
  );
}

function DemoButton({ size = 'lg', testid = 'landing-demo-btn' }: { size?: 'lg' | 'md'; testid?: string }) {
  const enterApp = useAppStore((s) => s.enterApp);
  return (
    <button
      onClick={enterApp}
      data-testid={testid}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card font-semibold text-foreground transition-all hover:bg-muted active:scale-[0.98]',
        size === 'lg' ? 'h-12 px-7 text-[15px]' : 'h-10 px-5 text-sm',
      )}
    >
      Open planner
      <ArrowRight className="size-4" aria-hidden />
    </button>
  );
}

// ── sign-in error ────────────────────────────────────────────────────────────

/**
 * Persistent explanation for failed sign-ins (Google redirect and email
 * flows both route their failures into the auth store). Critical for
 * supervised child accounts (Family Link): Google bounces the flow back
 * without a session and — without this card — the user would just see the
 * landing page again with no idea why. Offers the honest fallback: use the
 * app signed-out.
 */
function SignInErrorCard() {
  const error = useAuthStore((s) => s.error);
  if (!error) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      role="alert"
      data-testid="landing-error-card"
      className="mt-6 max-w-md rounded-2xl border border-destructive/30 bg-destructive/10 p-4"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-foreground">{error.message}</p>
          {error.hint && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{error.hint}</p>
          )}
          {error.code && (
            <p className="mt-1.5 font-mono text-[10px] uppercase tracking-wide text-muted-foreground/80">
              {error.code}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EMAIL_EVENT))}
              data-testid="landing-error-email"
              className="inline-flex h-8 items-center rounded-full border border-primary/40 bg-primary/10 px-3.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
            >
              <Mail className="mr-1 size-3.5" aria-hidden />
              Use email instead
            </button>
            <button
              onClick={() => {
                useAuthStore.getState().setError(null);
                useAppStore.getState().enterApp();
              }}
              data-testid="landing-error-continue"
              className="inline-flex h-8 items-center rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-all hover:brightness-105 active:scale-[0.98]"
            >
              Continue without sign-in
              <ArrowRight className="ml-1 size-3.5" aria-hidden />
            </button>
            <button
              onClick={() => useAuthStore.getState().setError(null)}
              data-testid="landing-error-dismiss"
              className="inline-flex h-8 items-center rounded-full border border-border px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ── email sign-in ────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email + password sign-in / registration as an alternative to the Google
 * flow. Works where Google refuses the account at all (supervised child
 * accounts), needs only the Email/Password provider enabled. Errors land
 * in the same persistent SignInErrorCard as the Google flow.
 */
function EmailAuthPanel() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // The sign-in error card sends users straight here — Google refuses
  // supervised child accounts, but email + password never involves Google.
  useEffect(() => {
    const openPanel = () => {
      setOpen(true);
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener(OPEN_EMAIL_EVENT, openPanel);
    return () => window.removeEventListener(OPEN_EMAIL_EVENT, openPanel);
  }, []);

  const surfaceError = (message: string, hint?: string, code?: string) => {
    useAuthStore.getState().setError({ message, hint, code });
    toast.error(message, { description: hint, duration: 12000 });
  };

  const requireFirebase = () => {
    if (isFirebaseConfigured) return true;
    toast.info('Sign-in needs a Firebase project', {
      description:
        'Open Settings → Account inside the app for the 2-minute setup guide. The planner works without an account.',
      duration: 8000,
    });
    return false;
  };

  const submit = async () => {
    if (!requireFirebase()) return;
    const clean = email.trim();
    if (!EMAIL_RE.test(clean)) {
      toast.error('Enter a valid email address');
      return;
    }
    if (password.length < 6) {
      toast.error('Password needs at least 6 characters');
      return;
    }
    setBusy(true);
    try {
      const outcome =
        mode === 'signin'
          ? await startEmailSignIn(clean, password)
          : await startEmailSignUp(clean, password);
      if (!outcome) return; // success — auth provider flips the gate
      if (outcome.kind === 'error') surfaceError(outcome.message, outcome.hint, outcome.code);
    } catch {
      useAuthStore.getState().setError({
        message: "Sign-in didn't complete.",
        hint: 'Something went wrong — check the Firebase configuration (Email/Password provider enabled?).',
      });
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!requireFirebase()) return;
    const clean = email.trim();
    if (!EMAIL_RE.test(clean)) {
      toast.error('Type your email above first, then tap Forgot password');
      return;
    }
    setBusy(true);
    try {
      const outcome = await sendPasswordReset(clean);
      if (!outcome) return; // defensive — reset never resolves null
      if (outcome.kind === 'sent') {
        toast.success('Password reset email sent', {
          description: `Check ${clean} — also look in spam.`,
          duration: 10000,
        });
      } else if (outcome.kind === 'error') {
        surfaceError(outcome.message, outcome.hint, outcome.code);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={panelRef} className="mt-3 w-full max-w-md">
      <button
        onClick={() => setOpen((v) => !v)}
        data-testid="landing-email-toggle"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <Mail className="size-4" aria-hidden />
        {open ? 'Hide email sign-in' : 'Or sign in with email & password'}
      </button>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          data-testid="landing-email-panel"
          className="mt-3 rounded-2xl border bg-card p-4 shadow-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="space-y-3"
          >
            <div>
              <Label htmlFor="landing-email" className="text-xs font-semibold">
                Email
              </Label>
              <Input
                id="landing-email"
                data-testid="landing-email-input"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="landing-password" className="text-xs font-semibold">
                Password
              </Label>
              <Input
                id="landing-password"
                data-testid="landing-password-input"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                className="mt-1.5"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              data-testid="landing-email-submit"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-70"
            >
              {busy ? (
                <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
              ) : null}
              {busy ? 'Connecting…' : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
            <button
              onClick={() => setMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
              data-testid="landing-email-switch"
              className="font-semibold text-primary hover:underline"
            >
              {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
            </button>
            {mode === 'signin' && (
              <button
                onClick={forgot}
                data-testid="landing-email-reset"
                className="text-muted-foreground transition-colors hover:text-foreground hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            The email is only your login id — it never leaves your own Firebase project. Works
            even when Google refuses a supervised child account.
          </p>
        </motion.div>
      )}
    </div>
  );
}

// ── phone mockup ──────────────────────────────────────────────────────────

function PhoneMockup() {
  return (
    <div className="mx-auto w-full max-w-sm space-y-4 rounded-[2rem] border bg-card p-6 shadow-xl">
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">Plan your way</p>
      <div className="rounded-2xl border p-5"><h2 className="text-lg font-bold">Quick & easy</h2><p className="mt-2 text-sm text-muted-foreground">Capture a clear action and get started.</p></div>
      <div className="rounded-2xl border p-5"><h2 className="text-lg font-bold">Thoughtful planning</h2><p className="mt-2 text-sm text-muted-foreground">Choose an outcome. Break it into steps. Focus on the next action.</p></div>
      <p className="text-sm text-muted-foreground">See what you achieved, one day at a time.</p>
    </div>
  );
}

const FEATURES = [
  {
    icon: LayoutGrid,
    hex: '#ee8172',
    title: 'A day you can see',
    body: 'Every task is a color block on a 24-hour timeline. Drag to reschedule, pull the edge to resize — the plan and reality share one canvas.',
  },
  {
    icon: Timer,
    hex: '#5fbfb0',
    title: 'A timer that never lies',
    body: 'Elapsed time is computed from timestamps, so a refresh, a background tab, or a killed app never loses a second.',
  },
  {
    icon: BadgeCheck,
    hex: '#7dc57d',
    title: 'Outcomes you can see',
    body: 'Define what finished looks like, break larger tasks into manageable steps, and keep a record of what you achieved.',
  },
  {
    icon: ChartNoAxesColumn,
    hex: '#9c8bd9',
    title: 'Insights into your progress',
    body: 'Review completed tasks, important outcomes, and the time you spent. Use what you learn to plan your next week.',
  },
  {
    icon: WifiOff,
    hex: '#6e96b8',
    title: 'Offline-first, always',
    body: 'Install it as a PWA and plan with zero connection. Firestore queues every change and replays it the moment you are back online.',
  },
  {
    icon: ShieldCheck,
    hex: '#e58bb4',
    title: 'Your cloud, your rules',
    body: 'Sign in with Google and your data syncs to a private per-user Firestore tree guarded by security rules. Sign out and it stays on-device.',
  },
];

const STEPS = [
  {
    n: '1',
    title: 'Plan',
    body: 'Capture a quick action, or define an outcome and break larger work into small steps. Fit the plan to your available time.',
  },
  {
    n: '2',
    title: 'Track',
    body: 'Start the drift-proof clock and go. Even if the app dies mid-session, the timestamps survive and recover.',
  },
  {
    n: '3',
    title: 'Reflect',
    body: 'Record what you finished, preserve partial progress, and see your achievements across the week.',
  },
];

export function Landing() {
  const mounted = useMounted();

  return (
    <div className="min-h-dvh bg-background" data-testid="landing">
      {/* ── nav ──────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-lg">
        <nav className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6" aria-label="Main">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/30">
              <CalendarCheck2 className="size-5" aria-hidden />
            </span>
            <span className="hidden text-[17px] font-bold tracking-tight min-[420px]:block">Structure Planner</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <DemoButton size="md" testid="landing-demo-btn-nav" />
            </div>
            <LoginButton size="md" testid="landing-login-btn-nav" />
          </div>
        </nav>
      </header>

      <main>
        {/* ── hero ─────────────────────────────────────────────── */}
        <section className="relative overflow-hidden px-4 pb-20 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto grid max-w-5xl items-center gap-14 lg:grid-cols-[1.1fr_0.9fr]">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={mounted ? { opacity: 1, y: 0 } : undefined}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            >
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary">
                Plan · Track · Reflect honestly
              </span>
              <h1 className="mt-5 text-[2.6rem] font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
                Own your day.
                <br />
                <span className="text-primary">Know your hours.</span>
              </h1>
              <p className="mt-5 max-w-md text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
                Structure Planner lays your day on a living timeline, times every task with a
                drift-proof clock, and turns what actually happened into sharper estimates.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <LoginButton />
                <DemoButton />
              </div>
              <EmailAuthPanel />
              <SignInErrorCard />
              <p className="mt-4 text-xs text-muted-foreground">
                The planner works entirely on this device — no account needed. Sign in to sync via your
                own Firebase + Firestore.
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={mounted ? { opacity: 1, scale: 1 } : undefined}
              transition={{ duration: 0.7, ease: 'easeOut', delay: 0.15 }}
            >
              <PhoneMockup />
            </motion.div>
          </div>
        </section>

        {/* ── features ─────────────────────────────────────────── */}
        <section className="px-4 py-20 sm:px-6" aria-label="Features">
          <div className="mx-auto max-w-5xl">
            <motion.div {...fadeUp} className="mx-auto max-w-xl text-center">
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                Everything serves the honest number
              </h2>
              <p className="mt-3 text-muted-foreground">
                Not another todo list — a feedback loop between what you planned, what you did, and
                what you learn from it.
              </p>
            </motion.div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <motion.article
                  key={f.title}
                  {...fadeUp}
                  transition={{ ...fadeUp.transition, delay: (i % 3) * 0.08 }}
                  className="group rounded-3xl border bg-card p-6 transition-shadow hover:shadow-lg hover:shadow-foreground/5"
                >
                  <span
                    className="grid size-11 place-items-center rounded-2xl"
                    style={{ backgroundColor: `${f.hex}26`, color: f.hex }}
                  >
                    <f.icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-[15px] font-bold">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* ── how it works ─────────────────────────────────────── */}
        <section className="px-4 py-20 sm:px-6" aria-label="How it works">
          <div className="mx-auto max-w-5xl">
            <motion.h2 {...fadeUp} className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
              Three moves, repeated daily
            </motion.h2>
            <ol className="mt-12 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <motion.li
                  key={s.n}
                  {...fadeUp}
                  transition={{ ...fadeUp.transition, delay: i * 0.1 }}
                  className="relative rounded-3xl border bg-card p-6"
                >
                  <span className="grid size-10 place-items-center rounded-full bg-primary/12 text-lg font-extrabold text-primary">
                    {s.n}
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── insights band ────────────────────────────────────── */}
        <section className="px-4 py-10 sm:px-6" aria-label="Achievements">
          <div className="mx-auto max-w-5xl rounded-[2rem] border bg-card px-6 py-12 text-center">
            <h2 className="text-3xl font-bold">Make your progress visible</h2>
            <p className="mx-auto mt-4 max-w-xl text-sm text-muted-foreground">Keep a record of completed work, the outcomes you achieved, and the time you spent. Build your next plan from what you learned.</p>
          </div>
        </section>

        {/* ── final CTA ────────────────────────────────────────── */}
        <section className="px-4 py-20 sm:px-6">
          <motion.div
            {...fadeUp}
            className="relative mx-auto max-w-3xl overflow-hidden rounded-[2.5rem] bg-primary px-6 py-14 text-center text-primary-foreground shadow-xl shadow-primary/20 sm:px-12"
          >
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Start your most honest week yet
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm text-primary-foreground/85 sm:text-base">
              Plan tomorrow in two minutes tonight. Your future estimates will thank you.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <LoginButton tone="white" />
              <button
                onClick={() => useAppStore.getState().enterApp()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-primary-foreground/50 px-7 text-[15px] font-semibold transition-all hover:bg-primary-foreground/10 active:scale-[0.98]"
              >
                Open planner
                <ArrowRight className="size-4" aria-hidden />
              </button>
            </div>
          </motion.div>
        </section>
      </main>

      {/* ── footer ───────────────────────────────────────────── */}
      <footer className="border-t border-border/60 px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-xl bg-primary text-primary-foreground">
              <CalendarCheck2 className="size-4" aria-hidden />
            </span>
            <span className="text-sm font-bold">Structure Planner</span>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Firebase Auth · Firestore offline persistence · Next.js PWA
          </p>
          <p className="text-xs text-muted-foreground">© 2026 Structure Planner</p>
        </div>
      </footer>
    </div>
  );
}
