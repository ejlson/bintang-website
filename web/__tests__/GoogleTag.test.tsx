import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { GoogleTag } from "@/components/GoogleTag";
import { CONSENT_KEY, GA_COOKIES, GA_ID, NO_CONSENT, setConsent, resetConsentMemory } from "@/lib/consent";

// next/script injects tags in the browser; here it renders a marker with its props.
vi.mock("next/script", () => ({
  default: ({ id, src, children }: { id: string; src?: string; children?: ReactNode }) => (
    <div data-testid={id} data-src={src}>
      {children}
    </div>
  ),
}));

const grant = () => act(() => setConsent({ analytics: true, marketing: false }));
const CONFIG = { allow_google_signals: false, allow_ad_personalization_signals: false };
const configCalls = (gtag: ReturnType<typeof vi.fn>) => gtag.mock.calls.filter((c) => c[0] === "config");
const events = (gtag: ReturnType<typeof vi.fn>) => gtag.mock.calls.filter((c) => c[0] === "event");
const disableFlag = () => (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`];

beforeEach(() => {
  resetConsentMemory();
  localStorage.clear();
  delete window.gtag;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.gtag;
});

describe("GoogleTag", () => {
  it("renders nothing without consent", () => {
    const { container } = render(<GoogleTag />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("google-tag-src")).toBeNull();
  });

  it("renders nothing after a refusal", () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ ...NO_CONSENT, asked: ["analytics"] }));
    const { container } = render(<GoogleTag />);
    expect(container).toBeEmptyDOMElement();
  });

  it("loads gtag.js for Bintang's ID once analytics is granted, consent defaults denied, config with signals and ad personalisation off", () => {
    delete window.dataLayer;
    render(<GoogleTag />);
    expect(window.gtag).toBeUndefined(); // nothing set up before consent
    grant();
    expect(screen.getByTestId("google-tag-src")).toHaveAttribute(
      "data-src",
      `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`,
    );
    const calls = (window.dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>));
    expect(calls[0][0]).toBe("js");
    expect(calls[1]).toEqual([
      "consent",
      "default",
      { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" },
    ]);
    expect(calls).toContainEqual(["consent", "update", { analytics_storage: "granted" }]);
    expect(calls).toContainEqual(["config", GA_ID, CONFIG]);
    // GA sends the first page view itself (default send_page_view), and no manual one.
    expect(JSON.stringify(calls)).not.toMatch(/send_page_view|page_view/);
    expect(disableFlag()).toBe(false);
    delete window.dataLayer;
  });

  it("a withdrawal then a fresh grant in the same visit switches it back on without a second config (page view)", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    render(<GoogleTag />);
    grant();
    act(() => setConsent(NO_CONSENT));
    expect(disableFlag()).toBe(true);
    grant();
    expect(disableFlag()).toBe(false);
    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "granted" });
    expect(configCalls(gtag)).toEqual([["config", GA_ID, CONFIG]]);
    expect(events(gtag)).toHaveLength(0);
    expect(screen.getByTestId("google-tag-src")).toBeInTheDocument();
  });

  it("renders the tag straight away for a visitor who accepted before", () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: true, marketing: false, asked: ["analytics"] }));
    render(<GoogleTag />);
    expect(screen.getByTestId("google-tag-src")).toBeInTheDocument();
  });

  it("withdrawing removes the tag and switches gtag off for the rest of the page view", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    render(<GoogleTag />);
    grant();
    act(() => setConsent(NO_CONSENT));
    expect(screen.queryByTestId("google-tag-src")).toBeNull();
    expect(disableFlag()).toBe(true);
    expect(gtag).toHaveBeenLastCalledWith("consent", "update", { analytics_storage: "denied" });
  });

  it("before consent defines no gtag or dataLayer and puts nothing from Google in the page", () => {
    delete window.dataLayer;
    render(<GoogleTag />);
    expect(window.gtag).toBeUndefined();
    expect(window.dataLayer).toBeUndefined();
    expect(document.documentElement.innerHTML).not.toMatch(/googletagmanager|google-analytics/);
    expect(disableFlag()).toBe(true);
  });

  it.each([
    ["not JSON", "{not json"],
    ["JSON null", "null"],
    ["a string", JSON.stringify("granted")],
    ["analytics not literally true", JSON.stringify({ analytics: "true", marketing: false, asked: ["analytics"] })],
  ])("loads nothing when the stored record is %s", (_, raw) => {
    delete window.dataLayer;
    localStorage.setItem(CONSENT_KEY, raw);
    const { container } = render(<GoogleTag />);
    expect(container).toBeEmptyDOMElement();
    expect(window.gtag).toBeUndefined();
    expect(window.dataLayer).toBeUndefined();
  });

  it("loads nothing when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const { container } = render(<GoogleTag />);
    expect(container).toBeEmptyDOMElement();
    expect(window.gtag).toBeUndefined();
  });

  it("with the real stub, queues one config and no events, through re-renders and a withdraw/re-grant", () => {
    delete window.dataLayer;
    const { rerender } = render(<GoogleTag />);
    grant();
    rerender(<GoogleTag />);
    act(() => setConsent(NO_CONSENT));
    grant();
    const calls = (window.dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>));
    expect(calls.filter((c) => c[0] === "config")).toEqual([["config", GA_ID, CONFIG]]);
    expect(calls.filter((c) => c[0] === "event")).toHaveLength(0);
    delete window.dataLayer;
  });

  describe("GA cookies on withdrawal", () => {
    let writes: string[];
    beforeEach(() => {
      writes = [];
      vi.spyOn(document, "cookie", "set").mockImplementation((v: string) => void writes.push(v));
    });

    it("names _ga and _ga_<ID without G->", () => {
      expect(GA_COOKIES).toEqual(["_ga", "_ga_L85S7GQELC"]);
    });

    it("expires _ga and _ga_L85S7GQELC with no domain when analytics is turned off", () => {
      window.gtag = vi.fn();
      render(<GoogleTag />);
      grant();
      expect(writes).toHaveLength(0);
      act(() => setConsent(NO_CONSENT));
      for (const name of ["_ga", "_ga_L85S7GQELC"]) {
        expect(writes).toContain(`${name}=; Max-Age=0; path=/`);
      }
      expect(writes.every((w) => /=; Max-Age=0; path=\//.test(w))).toBe(true);
    });

    it("also expires them on the domain without www.", () => {
      vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, hostname: "www.bintang.example" });
      window.gtag = vi.fn();
      render(<GoogleTag />);
      grant();
      act(() => setConsent(NO_CONSENT));
      expect(writes).toContain("_ga=; Max-Age=0; path=/; domain=.www.bintang.example");
      expect(writes).toContain("_ga=; Max-Age=0; path=/; domain=.bintang.example");
      expect(writes).toContain("_ga_L85S7GQELC=; Max-Age=0; path=/; domain=.bintang.example");
    });

    it("expires them on every parent domain of a deeper host, as a workers.dev preview has", () => {
      vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, hostname: "bintang.rough-pine.workers.dev" });
      window.gtag = vi.fn();
      render(<GoogleTag />);
      grant();
      act(() => setConsent(NO_CONSENT));
      for (const d of ["bintang.rough-pine.workers.dev", "rough-pine.workers.dev", "workers.dev"]) {
        expect(writes).toContain(`_ga=; Max-Age=0; path=/; domain=.${d}`);
      }
      expect(writes).not.toContain("_ga=; Max-Age=0; path=/; domain=.dev");
    });

    it("a consenting visitor's cookies survive a page load, hydration included", async () => {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: true, marketing: false, asked: ["analytics"] }));
      window.gtag = vi.fn();
      // Server HTML first, then hydrate: the hook returns the server value (undefined) on the first pass.
      const html = renderToString(<GoogleTag />);
      const root = document.createElement("div");
      root.innerHTML = html;
      document.body.appendChild(root);
      await act(async () => {
        hydrateRoot(root, <GoogleTag />);
      });
      expect(window.gtag).toHaveBeenCalledWith("config", GA_ID, CONFIG);
      expect(writes).toHaveLength(0);
      root.remove();
    });

    it("touches no cookies for a visitor who hasn't answered", () => {
      render(<GoogleTag />);
      expect(writes).toHaveLength(0);
    });

    it("clears them for a stored refusal (e.g. withdrawn in another tab or visit)", () => {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ ...NO_CONSENT, asked: ["analytics"] }));
      render(<GoogleTag />);
      expect(writes).toContain("_ga=; Max-Age=0; path=/");
    });
  });
});
