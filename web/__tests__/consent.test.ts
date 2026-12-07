import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_KEY,
  DISMISS_KEY,
  GA_ID,
  NO_CONSENT,
  analyticsConfigured,
  configuredCategories,
  marketingConfigured,
  needsAsking,
  readConsent,
  readDismissed,
  setConsent,
  setDismissed,
  subscribeConsent,
  resetConsentMemory,
} from "@/lib/consent";

beforeEach(() => {
  resetConsentMemory();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("lib/consent: configuration", () => {
  it("has Bintang's GA4 ID as a constant, analytics on and marketing off", () => {
    expect(GA_ID).toBe("G-L85S7GQELC");
    expect(analyticsConfigured).toBe(true);
    expect(marketingConfigured).toBe(false);
    expect(configuredCategories()).toEqual(["analytics"]);
  });

  it("uses Bintang's own storage keys", () => {
    expect(CONSENT_KEY).toBe("bintang-consent-v1");
    expect(DISMISS_KEY).toBe("bintang-consent-asked-v1");
  });
});

describe("lib/consent: read and write", () => {
  it("reads null (not asked) when nothing is stored", () => {
    expect(readConsent()).toBeNull();
    expect(needsAsking(readConsent())).toBe(true);
  });

  it("writes a grant to localStorage, stamped with what was asked, and reads it back", () => {
    setConsent({ analytics: true, marketing: false });
    expect(JSON.parse(localStorage.getItem(CONSENT_KEY)!)).toEqual({
      analytics: true,
      marketing: false,
      asked: ["analytics"],
    });
    expect(readConsent()).toEqual({ analytics: true, marketing: false, asked: ["analytics"] });
    expect(needsAsking(readConsent())).toBe(false);
  });

  it("writes a refusal, which counts as answered", () => {
    setConsent(NO_CONSENT);
    expect(readConsent()).toEqual({ analytics: false, marketing: false, asked: ["analytics"] });
    expect(needsAsking(readConsent())).toBe(false);
  });

  it("never records marketing, which this site doesn't offer", () => {
    setConsent({ analytics: true, marketing: true });
    expect(readConsent()?.marketing).toBe(false);
  });

  it("reads a damaged record as not asked, never as a grant", () => {
    localStorage.setItem(CONSENT_KEY, "{not json");
    expect(readConsent()).toBeNull();
    localStorage.setItem(CONSENT_KEY, "null");
    expect(readConsent()).toBeNull();
    // A record without a real analytics answer is damaged, so the visitor is asked again.
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: "yes", marketing: 1, asked: ["analytics"] }));
    expect(readConsent()).toBeNull();
    // Anything but an explicit true is false; unknown purposes are dropped.
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: false, marketing: 1, asked: ["analytics", "evil"] }));
    expect(readConsent()).toEqual({ analytics: false, marketing: false, asked: ["analytics"] });
  });

  it("asks again when a record has no `asked` list (nothing older exists on this site)", () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: true, marketing: false }));
    expect(readConsent()).toBeNull();
    expect(needsAsking(readConsent())).toBe(true);
  });

  it("asks again if analytics wasn't on screen when they answered", () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: false, marketing: false, asked: ["marketing"] }));
    expect(needsAsking(readConsent())).toBe(true);
  });

  it("treats blocked storage as not asked, and still applies a choice to this page view", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(readConsent()).toBeNull();
    expect(readDismissed()).toBe(false);
    const fn = vi.fn();
    const off = subscribeConsent(fn);
    expect(() => setConsent({ analytics: true, marketing: false })).not.toThrow();
    expect(fn).toHaveBeenCalledWith({ analytics: true, marketing: false, asked: ["analytics"] });
    expect(() => setDismissed()).not.toThrow();
    off();
  });
});

describe("lib/consent: subscribers and the ×", () => {
  it("tells subscribers in this tab, and stops after unsubscribing", () => {
    const fn = vi.fn();
    const off = subscribeConsent(fn);
    setConsent({ analytics: true, marketing: false });
    expect(fn).toHaveBeenLastCalledWith({ analytics: true, marketing: false, asked: ["analytics"] });
    off();
    setConsent(NO_CONSENT);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("hears other tabs through the storage event, for its own key only", () => {
    const fn = vi.fn();
    const off = subscribeConsent(fn);
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: true, marketing: false, asked: ["analytics"] }));
    window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    expect(fn).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_KEY }));
    expect(fn).toHaveBeenCalledWith({ analytics: true, marketing: false, asked: ["analytics"] });
    off();
  });

  it("the × is noted in sessionStorage only, and records no consent", () => {
    expect(readDismissed()).toBe(false);
    setDismissed();
    expect(readDismissed()).toBe(true);
    expect(sessionStorage.getItem(DISMISS_KEY)).toBe("1");
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(readConsent()).toBeNull();
  });
});
