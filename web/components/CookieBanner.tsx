"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  analyticsConfigured,
  consentRequired,
  marketingConfigured,
  needsAsking,
  NO_CONSENT,
  setConsent,
  setDismissed,
} from "@/lib/consent";
import { useConsent, useDismissed } from "@/lib/useConsent";
import { isChristmasLive, isPromoOpen, promoSeen, subscribePromoOpen } from "@/lib/promo";
import styles from "./CookieBanner.module.css";

/**
 * Should the banner wait? While the Home title intro plays (lib/homeIntro), and
 * while the Christmas pop-up is open or still due to open by itself on this
 * visit to Home (lib/promo), so the two never stack. Everywhere else it shows
 * straight away. The intro hold counts only on Home: leaving Home mid-intro
 * can leave data-home-intro at "load"/"play", which mustn't hold the banner on
 * every other page.
 */
export function bannerHeld(pathname: string): boolean {
  const intro = document.documentElement.dataset.homeIntro;
  if (pathname === "/" && (intro === "load" || intro === "play")) return true;
  if (isPromoOpen()) return true;
  return pathname === "/" && isChristmasLive() && !promoSeen();
}

function useHeld(): boolean {
  const pathname = usePathname();
  const [held, setHeld] = useState(true);
  useEffect(() => {
    const update = () => setHeld(bannerHeld(pathname));
    update();
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-home-intro"] });
    const off = subscribePromoOpen(update);
    return () => {
      mo.disconnect();
      off();
    };
  }, [pathname]);
  return held;
}

/**
 * The cookie banner (SPEC.md › Cookies and analytics): a frosted card in the
 * bottom-left corner asking about analytics. Accept, Decline and Preferences
 * are three equal pills: refusing must be as easy as accepting (ICO), so
 * Accept and Decline must never differ in size or style.
 */
export function CookieBanner() {
  const consent = useConsent();
  const dismissed = useDismissed();
  const held = useHeld();
  // null = untouched. Unticked to start: a pre-ticked box isn't consent, so Save
  // with nothing ticked is a refusal. Someone asked again about a new purpose
  // sees their earlier answers, opened on the detail.
  const [prefsOpen, setShowPrefs] = useState<boolean | null>(null);
  const [analyticsPick, setAnalyticsOn] = useState<boolean | null>(null);
  const [marketingPick, setMarketingOn] = useState<boolean | null>(null);
  const showPrefs = prefsOpen ?? Boolean(consent);
  const analyticsOn = analyticsPick ?? consent?.analytics ?? false;
  const marketingOn = marketingPick ?? consent?.marketing ?? false;

  if (!consentRequired || consent === undefined || held) return null;
  if (!needsAsking(consent) || dismissed) return null;

  // The × records no consent: only that they've been asked this visit (lib/consent).
  const close = () => setDismissed();

  const acceptAll = () => setConsent({ analytics: analyticsConfigured, marketing: marketingConfigured });
  const save = () =>
    setConsent({ analytics: analyticsConfigured && analyticsOn, marketing: marketingConfigured && marketingOn });

  return (
    <aside className={styles.banner} role="region" aria-label="Cookie choices">
      <button type="button" className={styles.close} onClick={close} aria-label="Close without accepting">
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>

      <p className={styles.text}>
        We use cookies to measure how this site is used, only if you agree. We do not use them for advertising.{" "}
        {/* No prefetch: the banner is on every page, and the payload would be fetched on all of them. */}
        <Link className={styles.link} href="/privacy" prefetch={false}>
          Privacy notice
        </Link>
      </p>

      {showPrefs && (
        <div className={styles.prefs}>
          <div className={styles.pref}>
            <label className={styles.prefRow}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={marketingOn}
                disabled={!marketingConfigured}
                onChange={(e) => setMarketingOn(e.target.checked)}
              />
              <span className={styles.prefName}>Marketing</span>
            </label>
            <span className={styles.prefNote}>
              {marketingConfigured
                ? "Allows storage related to advertising."
                : "Not used on this site. We run no advertising or marketing cookies."}
            </span>
          </div>

          <div className={styles.pref}>
            <label className={styles.prefRow}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={analyticsOn}
                disabled={!analyticsConfigured}
                onChange={(e) => setAnalyticsOn(e.target.checked)}
              />
              <span className={styles.prefName}>Analytics</span>
            </label>
            <span className={styles.prefNote}>
              {analyticsConfigured
                ? "Allows storage related to analytics (e.g., visit durations)."
                : "Not used on this site."}
            </span>
          </div>
        </div>
      )}

      {/* Accept and Decline side by side and identical; Preferences/Save trails them, outlined. */}
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={acceptAll}>
          Accept
        </button>
        <button type="button" className={styles.button} onClick={() => setConsent(NO_CONSENT)}>
          Decline
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonOutline}`}
          onClick={() => (showPrefs ? save() : setShowPrefs(true))}
          aria-expanded={showPrefs ? undefined : false}
        >
          {showPrefs ? "Save" : "Preferences"}
        </button>
      </div>
    </aside>
  );
}

/**
 * On the privacy page: withdrawing has to be as easy as giving, so it lives
 * somewhere permanent. Turning analytics off unmounts GoogleTag at once, and
 * GoogleTag expires this site's _ga cookies (clearAnalyticsCookies).
 */
export function ConsentControl() {
  const consent = useConsent();
  const ready = consent !== undefined;

  if (!consentRequired) return null;

  const current = consent ?? NO_CONSENT;
  const flip = (key: "analytics" | "marketing", value: boolean) =>
    setConsent({ analytics: current.analytics, marketing: current.marketing, [key]: value });

  const rows = [
    { key: "analytics" as const, label: "Analytics", shown: analyticsConfigured },
    { key: "marketing" as const, label: "Marketing", shown: marketingConfigured },
  ].filter((r) => r.shown);

  return (
    <div className={styles.control}>
      {rows.map((r) => (
        <div key={r.key} className={styles.controlRow}>
          <p className={styles.controlState}>
            {!ready
              ? `${r.label}: checking…`
              : consent === null
                ? `${r.label}: off — you have not made a choice yet.`
                : `${r.label}: ${current[r.key] ? "ON" : "OFF"} for this browser.`}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              onClick={() => flip(r.key, false)}
              disabled={!ready || (consent !== null && !current[r.key])}
            >
              Turn off
            </button>
            <button
              type="button"
              className={styles.button}
              onClick={() => flip(r.key, true)}
              disabled={!ready || current[r.key]}
            >
              Turn on
            </button>
          </div>
        </div>
      ))}
      <p className={styles.controlNote}>
        Turning analytics off stops further measurement immediately and removes this site’s analytics cookies from
        your browser.
      </p>
    </div>
  );
}
