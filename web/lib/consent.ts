/**
 * Whether this visitor has agreed to analytics cookies (SPEC.md › Cookies and
 * analytics). One store: the cookie banner writes it, GoogleTag reads it and
 * the privacy page's ConsentControl changes it.
 *
 * Kept in localStorage, not a cookie: nothing is sent to any server, and a
 * cookie to remember that someone refused cookies would be the wrong look.
 * `null` means "not asked yet", which is not the same as "denied".
 */

/** Bintang's Google Analytics 4 property. Delete it (and GoogleTag) to remove analytics. */
export const GA_ID = "G-L85S7GQELC";

/** The first-party cookies Google Analytics sets: `_ga` and `_ga_<ID without "G-">`. */
export const GA_COOKIES = ["_ga", `_ga_${GA_ID.replace(/^G-/, "")}`];

/**
 * Expire this site's GA cookies (on withdrawal). GA sets them on the widest
 * domain it can, so each is expired with no domain, then on the hostname and
 * every parent domain (the browser ignores the ones it could never have set).
 */
export function clearAnalyticsCookies(): void {
  const parts = window.location.hostname.split(".");
  const domains = parts.slice(0, -1).map((_, i) => parts.slice(i).join("."));
  for (const name of GA_COOKIES) {
    document.cookie = `${name}=; Max-Age=0; path=/`;
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/; domain=.${d}`;
  }
}

export type ConsentCategories = {
  analytics: boolean;
  /** Always false here: the site runs no advertising or marketing tags. */
  marketing: boolean;
};

export type CategoryKey = keyof ConsentCategories;

/**
 * `asked` is which purposes were on screen when the visitor answered, so a
 * purpose added later is asked about without re-asking everything else
 * (needsAsking).
 */
export type ConsentRecord = ConsentCategories & { asked: CategoryKey[] };

export const NO_CONSENT: ConsentCategories = { analytics: false, marketing: false };

/** Bump the version if what a category covers changes: consent can't carry over to a new purpose. */
export const CONSENT_KEY = "bintang-consent-v1";
/** sessionStorage: the banner was closed with × this visit (not an answer). */
export const DISMISS_KEY = "bintang-consent-asked-v1";

export const analyticsConfigured = true;
export const marketingConfigured = false;
export const consentRequired = analyticsConfigured || marketingConfigured;

/** The purposes this build has something behind, in the order the banner lists them. */
export function configuredCategories(): CategoryKey[] {
  const out: CategoryKey[] = [];
  if (marketingConfigured) out.push("marketing");
  if (analyticsConfigured) out.push("analytics");
  return out;
}

/**
 * The stored answer, or null if there isn't one. Storage that throws (Safari
 * private mode, site data blocked) or a damaged record reads as "not asked",
 * never as a grant: only an explicit `true` counts.
 */
export function readConsent(): ConsentRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ConsentRecord> | null;
    // A real answer has an analytics boolean and the `asked` list setConsent stamps;
    // anything else (an array, {}, a hand-edited value) is damaged and asks again.
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    if (typeof v.analytics !== "boolean" || !Array.isArray(v.asked)) return null;
    return {
      analytics: v.analytics === true,
      marketing: v.marketing === true,
      asked: v.asked.filter((k): k is CategoryKey => k === "analytics" || k === "marketing"),
    };
  } catch {
    return null;
  }
}

// `storage` events only reach other tabs; these keep subscribers in this tab in step.
const listeners = new Set<(v: ConsentRecord | null) => void>();

// A choice that storage refused to keep still applies for this page view.
let unsaved: ConsentRecord | undefined;
// The last record read, reused while the stored text is unchanged (useSyncExternalStore needs a stable value).
let cachedRaw: string | null | undefined;
let cached: ConsentRecord | null = null;

/** readConsent for useConsent (lib/useConsent): the same object until the answer changes. */
export function consentSnapshot(): ConsentRecord | null {
  if (unsaved) return unsaved;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CONSENT_KEY);
  } catch {
    // Storage blocked: not asked.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = readConsent();
  }
  return cached;
}

export function setConsent(value: ConsentCategories): void {
  // Only purposes that exist can be granted, and `asked` is always stamped here.
  const record: ConsentRecord = {
    analytics: analyticsConfigured && value.analytics,
    marketing: marketingConfigured && value.marketing,
    asked: configuredCategories(),
  };
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify(record));
    unsaved = undefined;
  } catch {
    // Storage refused: the choice still applies to this page view, it just isn't remembered.
    unsaved = record;
  }
  listeners.forEach((fn) => fn(record));
}

/** Call `fn` whenever the answer changes, in this tab or another. Returns an unsubscribe function. */
export function subscribeConsent(fn: (v: ConsentRecord | null) => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === CONSENT_KEY) fn(readConsent());
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The × records no consent and no refusal: only that the visitor has been
 * asked this visit, in sessionStorage, so the banner doesn't come back on the
 * next page. It returns on their next visit. (In localStorage, × would become
 * a permanent silent refusal.)
 */
// A × that sessionStorage refused to keep still closes the banner for this page view.
let dismissedUnsaved = false;

export function readDismissed(): boolean {
  if (typeof window === "undefined") return false;
  if (dismissedUnsaved) return true;
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Storage refused: the banner still closes for this page view.
    dismissedUnsaved = true;
  }
  listeners.forEach((fn) => fn(readConsent()));
}

/** The banner's one condition: no answer yet, or a purpose now offered that wasn't when they answered. */
export function needsAsking(record: ConsentRecord | null): boolean {
  if (!consentRequired) return false;
  if (record === null) return true;
  return configuredCategories().some((c) => !record.asked.includes(c));
}

/** Tests only: forget choices held in memory because storage refused them (module state outlives a test). */
export function resetConsentMemory(): void {
  unsaved = undefined;
  dismissedUnsaved = false;
  cachedRaw = undefined;
  cached = null;
}
