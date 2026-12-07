"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";
import { clearAnalyticsCookies, GA_ID } from "@/lib/consent";
import { useConsent } from "@/lib/useConsent";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Google Analytics 4 (SPEC.md › Cookies and analytics). Nothing is requested
 * from Google until the visitor accepts analytics: UK PECR wants consent
 * before anything is written to the device, so the tag isn't loaded and
 * switched off, it isn't loaded at all. Consent Mode still starts denied, so
 * anything added to this tag later starts off too. Withdrawing unmounts it.
 *
 * Page views are GA's own: `config` sends the first, and GA4's Enhanced
 * Measurement ("page changes based on browser history events", on by default)
 * counts client-side navigations. There is no manual page_view, so nothing is
 * counted twice. If that Enhanced Measurement setting is turned off in GA,
 * client-side page changes stop being counted.
 */
export function GoogleTag() {
  // undefined while prerendering and hydrating (no storage there), so the tag
  // only ever appears on the client.
  const consent = useConsent();

  const analyticsOn = Boolean(consent?.analytics && GA_ID);
  // `config` runs once per page load: a re-grant after a withdrawal only lifts
  // the switches, so it can't send a second page view.
  const configured = useRef(false);
  // Clear GA cookies only on an actual refusal: a record saying analytics is
  // false (a withdrawal, or a stored Decline). Never while consent is unread
  // (undefined during hydration) or unanswered (null): clearing then would
  // wipe a consenting visitor's _ga on every page load before the stored
  // grant is read, and GA would count them as new each time.
  const refused = consent != null && consent.analytics === false;

  // gtag is set up here rather than in an inline <Script>, which next/script
  // runs only once per page load: a withdrawal then a fresh grant in the same
  // visit must switch it back on. Unmounting doesn't unload gtag.js, so a
  // withdrawal also sets GA's ga-disable flag, denies analytics_storage and
  // expires the _ga cookies GA set for this site.
  useEffect(() => {
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`] = !analyticsOn;
    if (!analyticsOn) {
      window.gtag?.("consent", "update", { analytics_storage: "denied" });
      if (refused) clearAnalyticsCookies();
      return;
    }
    if (typeof window.gtag !== "function") {
      const dataLayer = (window.dataLayer = window.dataLayer || []);
      window.gtag = function gtag() {
        // gtag.js reads the arguments object itself, not an array.
        // eslint-disable-next-line prefer-rest-params
        dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("consent", "default", {
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        analytics_storage: "denied",
      });
    }
    window.gtag("consent", "update", { analytics_storage: "granted" });
    if (configured.current) return;
    configured.current = true;
    // Signals and ad personalisation off in code, as the privacy notice says.
    window.gtag("config", GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  }, [analyticsOn, refused]);

  if (!analyticsOn) return null;

  return (
    <Script id="google-tag-src" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} />
  );
}
