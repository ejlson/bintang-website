import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Privacy, { metadata } from "@/app/privacy/page";
import { privacySections } from "@/components/PrivacyPage";
import sitemap from "@/app/sitemap";
import { BOOKING_URL } from "@/lib/nav";
import { SITE_URL } from "@/lib/seo";
import { site } from "@/lib/site";

describe("Privacy page", () => {
  it("has one h1 and a section heading for every part of the notice", () => {
    render(<Privacy />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy notice");
    const h2s = screen.getAllByRole("heading", { level: 2 });
    expect(h2s).toHaveLength(privacySections.length);
    // The section numbers are decorative (aria-hidden): each heading is named by its title alone.
    h2s.forEach((h, i) => expect(h).toHaveAccessibleName(privacySections[i].title));
  });

  it("lists every section in “On this page”, linked to its anchor", () => {
    const { container } = render(<Privacy />);
    const toc = screen.getByRole("navigation", { name: "On this page" });
    const hrefs = within(toc)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(privacySections.map((s) => `#${s.id}`));
    for (const s of privacySections) expect(container.querySelector(`section#${s.id}`)).not.toBeNull();
  });

  it("names the contact details from lib/site", () => {
    render(<Privacy />);
    const main = screen.getByRole("main");
    expect(main.querySelector(`a[href="mailto:${site.email}"]`)).toHaveTextContent(site.email);
    expect(main.querySelector(`a[href="tel:${site.phoneIntl}"]`)).toHaveTextContent(site.phone);
    expect(main).toHaveTextContent(`${site.street}, ${site.locality} ${site.postcode}`);
  });

  it("covers the facts: Cloudflare, Adobe Fonts, OpenTable, the ICO", () => {
    const { container } = render(<Privacy />);
    const main = screen.getByRole("main");
    for (const t of ["Cloudflare", "use.typekit.net", "OpenTable", "Information Commissioner’s Office"]) {
      expect(main).toHaveTextContent(t);
    }
    const booking = within(container.querySelector<HTMLElement>("#bookings-and-links")!).getByRole("link", { name: /Book a table/ });
    expect(booking).toHaveAttribute("href", BOOKING_URL);
    expect(booking).toHaveAccessibleName(expect.stringContaining("opens in a new tab"));
  });

  it("names the operator and its date, with no placeholders left", () => {
    render(<Privacy />);
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent("Sesame Jack Ltd");
    expect(main).toHaveTextContent("Last updated 7 December 2026");
    expect(main.textContent).not.toMatch(/\[[A-Z :]+\]|CONFIRM/);
  });

  it("no longer says the site sets no cookies or runs no analytics", () => {
    render(<Privacy />);
    const text = screen.getByRole("main").textContent ?? "";
    // The old flat claims; "Unless you agree to analytics, this site sets no cookies" is true and stays.
    expect(text).not.toContain("This site sets no cookies");
    expect(text).not.toMatch(/sets no cookies\. Below/);
    expect(text).toMatch(/Unless you agree to analytics \(below\), this site sets no cookies/);
    expect(text).not.toMatch(/no tracking/i);
    expect(text).not.toMatch(/don’t use analytics/i);
    expect(metadata.description).not.toMatch(/no cookies|no tracking/i);
    // Other ways of making the same flat claim.
    expect(text).not.toMatch(/\bno analytics(?! cookie is set until)/i); // the qualified "no analytics cookie is set until you choose Accept" is fine
    expect(text).not.toMatch(/(don[’']t|do not|never) (use|set) (any )?(cookies|analytics)/i);
    expect(metadata.description).not.toMatch(/no analytics/i);
    expect(metadata.description).toMatch(/Google Analytics only if you accept/);
  });

  it("describes Google Analytics: only after Accept, its cookies, consent, and a way to withdraw", () => {
    const { container } = render(<Privacy />);
    const section = container.querySelector<HTMLElement>("#cookies-and-analytics")!;
    expect(section).not.toBeNull();
    for (const t of ["Google Analytics", "“Accept”", "_ga", "_ga_<container-id>", "2 years", "lawful basis", "consent", "Google Signals"]) {
      expect(section).toHaveTextContent(t);
    }
    // ConsentControl: the withdrawal control lives in this section.
    expect(within(section).getByRole("button", { name: "Turn off" })).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Turn on" })).toBeInTheDocument();
    // The choice itself is kept in local storage, and Google is named as a processor.
    expect(container.querySelector("#in-your-browser")).toHaveTextContent("local storage");
    expect(container.querySelector("#who-else-sees-it")).toHaveTextContent("Google Analytics");
  });

  it("says where Google processes the data, how long it keeps it, and that turning off removes the cookies", () => {
    const { container } = render(<Privacy />);
    const section = container.querySelector<HTMLElement>("#cookies-and-analytics")!;
    for (const t of [
      "Google LLC",
      "United States",
      "data bridge",
      "standard contractual clauses",
      "14 months",
      "“Turn on”",
      "removes this site’s analytics cookies",
    ]) {
      expect(section).toHaveTextContent(t);
    }
    expect(section).not.toHaveTextContent("browser settings");
  });

  it("sets its canonical and Open Graph card with pageMeta", () => {
    expect(metadata.title).toBe("Privacy notice");
    expect(metadata.alternates?.canonical).toBe("/privacy");
    expect(metadata.openGraph).toMatchObject({ url: "/privacy", title: "Privacy notice · Bintang" });
  });

  it("is listed in the sitemap, at low priority", () => {
    const entry = sitemap().find((e) => e.url === `${SITE_URL}/privacy`);
    expect(entry).toMatchObject({ priority: 0.2 });
  });

  it("sets white type on About's red", () => {
    const css = readFileSync(join(process.cwd(), "components", "PrivacyPage.module.css"), "utf8");
    expect(css).toMatch(/\.page \{[^}]*background: var\(--red-deep\);[^}]*--ground: var\(--red-deep\);[^}]*color: #fff;/);
  });
});
