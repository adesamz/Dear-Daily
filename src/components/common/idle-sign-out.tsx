"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { IDLE_STORAGE_KEY, idleState } from "@/lib/idle";

const EVENTS = ["pointerdown", "keydown", "scroll", "touchstart", "wheel"] as const;

function readLast(): number | null {
  try {
    const v = Number(localStorage.getItem(IDLE_STORAGE_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
function writeLast(t: number) {
  try { localStorage.setItem(IDLE_STORAGE_KEY, String(t)); } catch { /* storage blocked: this tab still tracks */ }
}

/** The Pay with ARAF panel is open: the customer is busy in it, even though the shop page sees no clicks. */
function panelOpen() {
  return !!document.querySelector('[role="dialog"][aria-label^="Pay with ARAF"]');
}

/**
 * Signs a visitor out after 30 minutes without activity, with a one-minute "Still there?" warning.
 * Does nothing for visitors who are not signed in.
 */
export function IdleSignOut() {
  const [signedIn, setSignedIn] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const local = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    const supabase = createClient();
    // Signed out: forget the old activity time, so the next sign-in starts a fresh 30 minutes.
    const seen = (on: boolean) => { if (!on) { try { localStorage.removeItem(IDLE_STORAGE_KEY); } catch { /* ignore */ } } setSignedIn(on); };
    supabase.auth.getSession().then(({ data }) => seen(!!data.session)).catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((_e, session) => seen(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    done.current = false;
    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      local.current = now;
      if (now - lastWrite > 5_000) { lastWrite = now; writeLast(now); }
    };
    // A fresh sign-in starts the clock. A session left idle past the limit (say, a tab reopened the next day) is
    // signed out by the first check below.
    const prior = readLast();
    if (prior === null) touch();
    else local.current = prior;
    for (const e of EVENTS) window.addEventListener(e, touch, { passive: true });
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);

    async function signOut() {
      if (done.current) return;
      done.current = true;
      try { localStorage.removeItem(IDLE_STORAGE_KEY); } catch { /* ignore */ }
      try { await createClient().auth.signOut({ scope: "local" }); } catch { /* still leave the page */ }
      const next = window.location.pathname + window.location.search;
      // A full page load (not a client-side push) so every server-rendered part forgets the old session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?reason=idle&next=${encodeURIComponent(next)}`);
    }

    function check() {
      if (panelOpen()) touch();
      const last = Math.max(local.current, readLast() ?? 0);
      const s = idleState(last, Date.now());
      if (s.kind === "expired") void signOut();
      else setSecondsLeft(s.kind === "warning" ? s.secondsLeft : null);
    }
    const timer = window.setInterval(check, 1_000);
    return () => {
      window.clearInterval(timer);
      for (const e of EVENTS) window.removeEventListener(e, touch);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signedIn]);

  if (!signedIn || secondsLeft === null) return null;
  return (
    <div role="alertdialog" aria-live="assertive" aria-label="Still there?" className="fixed inset-x-4 bottom-4 z-[2147483001] mx-auto max-w-md rounded-2xl bg-plum p-4 text-white shadow-xl sm:inset-x-auto sm:right-6">
      <p className="font-semibold">Still there?</p>
      <p className="mt-1 text-sm text-white/85">
        You&rsquo;ve been inactive for a while. For your security you&rsquo;ll be signed out in {secondsLeft} second{secondsLeft === 1 ? "" : "s"}.
      </p>
      <button
        type="button"
        onClick={() => { local.current = Date.now(); writeLast(local.current); setSecondsLeft(null); }}
        className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-semibold text-plum"
      >
        Stay signed in
      </button>
    </div>
  );
}
