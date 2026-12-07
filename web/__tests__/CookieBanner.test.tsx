import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ChristmasPromo } from "@/components/ChristmasPromo";
import { bannerHeld, CookieBanner, ConsentControl } from "@/components/CookieBanner";
import { GoogleTag } from "@/components/GoogleTag";
import { CONSENT_KEY, DISMISS_KEY, GA_ID, NO_CONSENT, readConsent, setConsent, resetConsentMemory } from "@/lib/consent";
import { CHRISTMAS_ENDS, CHRISTMAS_PROMO_KEY, PROMO_DELAY_MS, isPromoOpen, setPromoOpen } from "@/lib/promo";

const nav = { pathname: "/menu" };
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
// next/script injects tags in the browser; here it renders a marker with its props.
vi.mock("next/script", () => ({
  default: ({ id, src }: { id: string; src?: string }) => <div data-testid={id} data-src={src} />,
}));

const banner = () => screen.queryByRole("region", { name: "Cookie choices" });
const button = (name: string) => within(banner()!).getByRole("button", { name });
/** Let a MutationObserver callback (a microtask) run inside act. */
const flush = () => act(async () => {});
const stored = () => JSON.parse(localStorage.getItem(CONSENT_KEY) ?? "null");

beforeEach(() => {
  resetConsentMemory();
  localStorage.clear();
  sessionStorage.clear();
  nav.pathname = "/menu";
  delete document.documentElement.dataset.homeIntro;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => setPromoOpen(false));
  localStorage.clear();
  sessionStorage.clear();
  delete document.documentElement.dataset.homeIntro;
});

describe("CookieBanner: asking", () => {
  it("shows when the visitor hasn't answered, with the privacy link and three pills", () => {
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    expect(banner()).toHaveTextContent(
      "We use cookies to measure how this site is used, only if you agree. We do not use them for advertising.",
    );
    expect(within(banner()!).getByRole("link", { name: "Privacy notice" })).toHaveAttribute("href", "/privacy");
    for (const name of ["Accept", "Decline", "Preferences"]) expect(button(name)).toBeInTheDocument();
    expect(button("Close without accepting")).toBeInTheDocument();
  });

  it("Accept records analytics granted and hides", () => {
    render(<CookieBanner />);
    fireEvent.click(button("Accept"));
    expect(stored()).toEqual({ analytics: true, marketing: false, asked: ["analytics"] });
    expect(banner()).toBeNull();
  });

  it("Decline records a refusal and hides", () => {
    render(<CookieBanner />);
    fireEvent.click(button("Decline"));
    expect(stored()).toEqual({ analytics: false, marketing: false, asked: ["analytics"] });
    expect(banner()).toBeNull();
  });

  it("Preferences opens unticked boxes (Marketing disabled); Save records what's ticked and hides", () => {
    render(<CookieBanner />);
    fireEvent.click(button("Preferences"));
    const marketing = within(banner()!).getByRole("checkbox", { name: "Marketing" });
    const analytics = within(banner()!).getByRole("checkbox", { name: "Analytics" });
    expect(marketing).toBeDisabled();
    expect(marketing).not.toBeChecked();
    expect(analytics).not.toBeChecked();
    expect(banner()).toHaveTextContent("Not used on this site. We run no advertising or marketing cookies.");
    fireEvent.click(analytics);
    fireEvent.click(button("Save"));
    expect(stored()).toEqual({ analytics: true, marketing: false, asked: ["analytics"] });
    expect(banner()).toBeNull();
  });

  it("Save with nothing ticked is a refusal", () => {
    render(<CookieBanner />);
    fireEvent.click(button("Preferences"));
    fireEvent.click(button("Save"));
    expect(stored()).toEqual({ analytics: false, marketing: false, asked: ["analytics"] });
  });

  it("the × records no consent, only that they were asked this visit", () => {
    render(<CookieBanner />);
    fireEvent.click(button("Close without accepting"));
    expect(banner()).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(readConsent()).toBeNull();
    expect(sessionStorage.getItem(DISMISS_KEY)).toBe("1");
  });

  it("stays hidden once answered, and after the × for the rest of the visit", () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: false, marketing: false, asked: ["analytics"] }));
    const { unmount } = render(<CookieBanner />);
    expect(banner()).toBeNull();
    unmount();
    localStorage.clear();
    sessionStorage.setItem(DISMISS_KEY, "1");
    render(<CookieBanner />);
    expect(banner()).toBeNull();
  });
});

describe("CookieBanner: damaged records and blocked storage", () => {
  it.each([
    ["not JSON", "{not json"],
    ["JSON null", "null"],
    ["a number", "42"],
    ["a string", JSON.stringify("accepted")],
    ["true", "true"],
  ])("asks again when the stored record is %s", (_, raw) => {
    localStorage.setItem(CONSENT_KEY, raw);
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
  });

  // SPEC: "Damaged records ... read as 'not asked'". These parse as objects but carry no answer.
  it.each([
    ["an array", "[]"],
    ["an empty object", "{}"],
  ])("asks again when the stored record is %s (no answer in it)", (_, raw) => {
    localStorage.setItem(CONSENT_KEY, raw);
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
  });

  it("shows when localStorage throws, and Accept and Decline still close it for this page view", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    expect(() => fireEvent.click(button("Decline"))).not.toThrow();
    expect(banner()).toBeNull();
    // lib/consent keeps the unsaved choice for the page view; a saved one replaces it.
    vi.restoreAllMocks();
    act(() => setConsent(NO_CONSENT));
    localStorage.clear();
  });

  it("the × still closes it for this page view when sessionStorage throws", () => {
    render(<CookieBanner />);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(() => fireEvent.click(button("Close without accepting"))).not.toThrow();
    expect(banner()).toBeNull();
  });
});

describe("CookieBanner: the × is for this visit only", () => {
  it("comes back on the next visit (a fresh session), still unanswered", () => {
    const { unmount } = render(<CookieBanner />);
    fireEvent.click(button("Close without accepting"));
    expect(banner()).toBeNull();
    unmount();
    sessionStorage.clear(); // the tab was closed
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it("loads nothing from Google", () => {
    delete window.gtag;
    render(
      <>
        <GoogleTag />
        <CookieBanner />
      </>,
    );
    fireEvent.click(button("Close without accepting"));
    expect(screen.queryByTestId("google-tag-src")).toBeNull();
    expect(window.gtag).toBeUndefined();
  });
});

describe("CookieBanner: waiting its turn", () => {
  it("waits for the Home title intro to finish", async () => {
    nav.pathname = "/";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CHRISTMAS_ENDS); // no Christmas pop-up
    document.documentElement.dataset.homeIntro = "play";
    render(<CookieBanner />);
    expect(banner()).toBeNull();
    document.documentElement.dataset.homeIntro = "skip";
    await flush();
    expect(banner()).toBeInTheDocument();
  });

  it("ignores an intro state left behind by leaving Home mid-intro", async () => {
    document.documentElement.dataset.homeIntro = "play";
    const { unmount } = render(<CookieBanner />); // nav.pathname is /menu
    expect(banner()).toBeInTheDocument();
    unmount();
    document.documentElement.dataset.homeIntro = "load";
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    expect(bannerHeld("/menu")).toBe(false);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CHRISTMAS_ENDS);
    expect(bannerHeld("/")).toBe(true);
  });

  it("on Home at Christmas, waits while the pop-up is due and open, then shows once it closes", async () => {
    nav.pathname = "/";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CHRISTMAS_ENDS - 1);
    document.documentElement.dataset.homeIntro = "skip";
    render(<CookieBanner />);
    expect(banner()).toBeNull(); // due to open by itself
    act(() => {
      sessionStorage.setItem(CHRISTMAS_PROMO_KEY, "1");
      setPromoOpen(true);
    });
    expect(banner()).toBeNull(); // open
    act(() => setPromoOpen(false));
    expect(banner()).toBeInTheDocument();
  });

  it("shows straight away on Home when the pop-up won't open (already seen, or out of season)", () => {
    nav.pathname = "/";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CHRISTMAS_ENDS - 1);
    sessionStorage.setItem(CHRISTMAS_PROMO_KEY, "1");
    const { unmount } = render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    unmount();
    sessionStorage.clear();
    vi.setSystemTime(CHRISTMAS_ENDS);
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
  });

  it("hides while the pop-up is reopened from the corner mini", () => {
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
    act(() => setPromoOpen(true));
    expect(banner()).toBeNull();
    act(() => setPromoOpen(false));
    expect(banner()).toBeInTheDocument();
  });
});

describe("CookieBanner with the real Christmas pop-up on Home", () => {
  const promoDialog = () => screen.queryByRole("dialog", { name: "Christmas at Bintang" });
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  beforeEach(() => {
    nav.pathname = "/";
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(CHRISTMAS_ENDS - 1);
    document.documentElement.dataset.homeIntro = "skip";
  });

  const renderHome = () =>
    render(
      <>
        <ChristmasPromo />
        <CookieBanner />
      </>,
    );

  it("stays hidden while the pop-up opens by itself and fades out, then shows", async () => {
    renderHome();
    expect(banner()).toBeNull();
    await advance(PROMO_DELAY_MS);
    expect(promoDialog()).toBeInTheDocument();
    expect(isPromoOpen()).toBe(true);
    expect(banner()).toBeNull();
    fireEvent.click(within(promoDialog()!).getByRole("button", { name: "Close" }));
    expect(banner()).toBeNull(); // still fading out
    await advance(1000);
    expect(promoDialog()).toBeNull();
    expect(isPromoOpen()).toBe(false);
    expect(banner()).toBeInTheDocument();
  });

  it("hides again while the pop-up is reopened from the corner mini", async () => {
    sessionStorage.setItem(CHRISTMAS_PROMO_KEY, "1"); // already seen this visit
    renderHome();
    expect(banner()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Christmas at Bintang: see the offer" }));
    expect(promoDialog()).toBeInTheDocument();
    expect(banner()).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await advance(1000);
    expect(banner()).toBeInTheDocument();
  });

  it("is released if the pop-up unmounts while open (leaving Home)", async () => {
    const { unmount } = render(<ChristmasPromo />);
    await advance(PROMO_DELAY_MS);
    expect(isPromoOpen()).toBe(true);
    unmount();
    expect(isPromoOpen()).toBe(false);
    nav.pathname = "/menu";
    render(<CookieBanner />);
    expect(banner()).toBeInTheDocument();
  });
});

describe("ConsentControl with GoogleTag", () => {
  const flag = () => (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`];

  it("Turn off sets the ga-disable flag and removes the tag; Turn on clears it", async () => {
    window.gtag = vi.fn();
    act(() => setConsent({ analytics: true, marketing: false }));
    render(
      <>
        <GoogleTag />
        <ConsentControl />
      </>,
    );
    await flush();
    expect(screen.getByTestId("google-tag-src")).toBeInTheDocument();
    expect(flag()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(flag()).toBe(true);
    expect(screen.queryByTestId("google-tag-src")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(flag()).toBe(false);
    expect(screen.getByTestId("google-tag-src")).toBeInTheDocument();
    act(() => setConsent(NO_CONSENT));
    delete window.gtag;
  });
});

describe("CookieBanner: CSS", () => {
  const css = readFileSync(join(process.cwd(), "components", "CookieBanner.module.css"), "utf8");

  it("is a fixed card under the menu and pop-up, with Accept and Decline the same pill", () => {
    const rule = css.match(/\.banner \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toMatch(/position: fixed/);
    expect(rule).toMatch(/z-index: 40/);
    expect(rule).toMatch(/view-transition-name: consent-banner/);
    expect(rule).toMatch(/color-mix\(in srgb, var\(--red-deep\) 88%, transparent\)/);
    expect(css).toMatch(/grid-template-columns: repeat\(3, 1fr\)/);
  });

  it("lifts the phone sheet clear of the Christmas bauble", () => {
    expect(css).toMatch(/:global\(html:has\(\[data-promo-mini\]\)\) \.banner \{\s*bottom: 112px;/);
  });

  it("lifts the card and phone sheet clear of the Home hero's pause button, with the bauble's lift winning on phones", () => {
    const hero = readFileSync(join(process.cwd(), "components", "Hero.module.css"), "utf8");
    const heroTsx = readFileSync(join(process.cwd(), "components", "Hero.tsx"), "utf8");
    expect(heroTsx).toMatch(/className=\{`\$\{styles\.pause\}[^`]*`\}\s*data-hero-pause/);
    // The pause button's top edge: bottom + 44px height, desktop and phones.
    expect(hero).toMatch(/\.pause \{[^}]*bottom: 20px;[^}]*height: 44px;/);
    expect(hero).toMatch(/@media \(width < 768px\)[\s\S]*?\.pause \{\s*left: 16px;\s*bottom: 24px;/);
    const lift = css.match(/:global\(html:has\(\[data-hero-pause\]\)\) \.banner \{\s*bottom: (\d+)px;/);
    expect(Number(lift?.[1])).toBeGreaterThanOrEqual(24 + 44 + 8);
    // Outside the phone query and before the bauble rule, so the bauble's 112px wins on phones.
    expect(css.indexOf("[data-hero-pause]")).toBeLessThan(css.indexOf("@media (max-width: 560px)"));
  });

  it("sits under the outgoing page in a page wipe (globals.css)", () => {
    const g = readFileSync(join(process.cwd(), "app", "globals.css"), "utf8");
    expect(g).toMatch(/::view-transition-group\(\.page-out\) \{\s*z-index: 3;/);
    expect(g).toMatch(/::view-transition-group\(consent-banner\) \{\s*z-index: 2;/);
    expect(g).toMatch(/::view-transition-group\(\.page-under\) \{\s*z-index: 1;/);
  });
});

describe("ConsentControl", () => {
  it("states the choice and turns analytics on and off", async () => {
    render(<ConsentControl />);
    await flush();
    expect(screen.getByText("Analytics: off — you have not made a choice yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(stored()).toMatchObject({ analytics: true });
    expect(screen.getByText("Analytics: ON for this browser.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn on" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(stored()).toMatchObject({ analytics: false });
    expect(screen.getByText("Analytics: OFF for this browser.")).toBeInTheDocument();
    expect(screen.getByText(/removes this site’s analytics cookies/)).toBeInTheDocument();
    expect(screen.queryByText(/browser settings/)).toBeNull();
  });
});
