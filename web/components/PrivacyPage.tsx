import type { ReactNode } from "react";
import { BOOKING_URL } from "@/lib/nav";
import { site } from "@/lib/site";
import { ConsentControl } from "./CookieBanner";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import styles from "./PrivacyPage.module.css";

const email = (
  <a href={`mailto:${site.email}`}>{site.email}</a>
);
const phone = <a href={`tel:${site.phoneIntl}`}>{site.phone}</a>;

type Section = { id: string; title: string; body: ReactNode };

export const privacySections: Section[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <>
        <p>
          This website is run by Sesame Jack Ltd (“Bintang”, “we”), {site.street}, {site.locality}{" "}
          {site.postcode}. We decide how the data described here is used, which makes us its controller under UK GDPR.
        </p>
        <p>
          Questions about your data: {email} or {phone}.
        </p>
      </>
    ),
  },
  {
    id: "when-you-visit",
    title: "When you visit",
    body: (
      <p>
        The site is hosted by Cloudflare. To send you pages and protect the site from attacks, Cloudflare processes the
        technical details every browser sends: your IP address, browser type and the pages you ask for. We rely on our
        legitimate interest in running a working, secure website.
      </p>
    ),
  },
  {
    id: "our-typeface",
    title: "Our typeface",
    body: (
      <p>
        Our lettering comes from Adobe Fonts. Your browser fetches it from use.typekit.net and p.typekit.net, so Adobe
        receives your IP address and the address of the page. Adobe says it does not set cookies for this, and its own
        privacy policy covers that data.
      </p>
    ),
  },
  {
    id: "in-your-browser",
    title: "In your browser",
    body: (
      <>
        <p>
          Unless you agree to analytics (below), this site sets no cookies. It keeps a few small notes in your
          browser’s session storage: whether you’ve already seen the opening animation and, this Christmas, our
          Christmas pop-up; where you were on a page, so the back button returns you there; and whether you closed the
          cookie banner without choosing. They contain nothing about you, are never sent to us, and are cleared when
          you close the tab.
        </p>
        <p>
          Your cookie choice is kept in your browser’s local storage, so we can remember it without setting a cookie.
          It is never sent to us and stays until you change it or clear your browser’s data.
        </p>
      </>
    ),
  },
  {
    id: "cookies-and-analytics",
    title: "Cookies and analytics",
    body: (
      <>
        <p>
          We use Google Analytics, and only if you agree to it. Nothing is measured and no analytics cookie is set
          until you choose “Accept” on the cookie banner, tick Analytics under “Preferences” and save, or use “Turn
          on” at the end of this section. If you
          decline, or close the banner, the Google Analytics script is never loaded, so your browser makes no request
          to Google for it.
        </p>
        <p>If you accept, Google Analytics sets two cookies:</p>
        <ul className={styles.list}>
          <li>
            <strong>_ga</strong>: tells one browser from another, so a returning visit isn’t counted as a new person.
            Expires after 2 years.
          </li>
          <li>
            <strong>_ga_&lt;container-id&gt;</strong>: keeps the state of your current visit. Expires after 2 years.
          </li>
        </ul>
        <p>
          We use it to see which pages are visited and how people find their way around the site, never to identify
          you. We have not enabled Google Signals, advertising features or remarketing, and Google Analytics doesn’t
          receive your name, your email address or anything you tell us.
        </p>
        <p>
          Google Analytics is run by Google LLC, which may process this data in the United States. For visitors in the
          UK, that transfer is covered by the UK’s data bridge with the US and Google’s standard contractual clauses.
          Google Analytics keeps the detailed, visitor-level data for no longer than 14 months and then deletes it;
          after that only totals with no individual visitor in them remain in our reports.
        </p>
        <p>
          Our lawful basis for this is your consent. You can withdraw it at any time, as easily as you gave it, with
          the control below; that stops any further measurement straight away and removes this site’s analytics
          cookies from your browser.
        </p>
        <ConsentControl />
      </>
    ),
  },
  {
    id: "bookings-and-links",
    title: "Bookings and links",
    body: (
      <p>
        <a href={BOOKING_URL} target="_blank" rel="noopener">
          Book a table<span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        takes you to OpenTable, which handles your booking under its own privacy policy. Links to Instagram, TikTok and
        Google Maps work the same way: once you’re on their site, their policies apply.
      </p>
    ),
  },
  {
    id: "when-you-contact-us",
    title: "When you contact us",
    body: (
      <>
        <p>
          If you email or phone us, we use what you tell us (your name, contact details, the date and size of your
          party, and anything you share about allergies or access) to reply and to look after your visit. We rely on
          taking the steps you’ve asked for before a booking, and on our legitimate interests. Allergy and access
          details count as health information: we use them only to look after you, with your consent.
        </p>
        <p>
          We keep emails only for as long as we need them to deal with your enquiry or visit, then delete them.
        </p>
      </>
    ),
  },
  {
    id: "who-else-sees-it",
    title: "Who else sees it",
    body: (
      <p>
        We never sell your data or use it for marketing. Cloudflare, Adobe and Google (who runs our email and, if you
        accept analytics cookies, Google Analytics) process data for the purposes above. Some of them work outside the UK; they rely on the safeguards UK law requires for
        international transfers.
      </p>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <p>
          You can ask us for a copy of the data we hold about you, to correct it, to delete it, to restrict or object
          to how we use it, or to receive it in a portable form. Email {email} and we’ll reply within one month.
        </p>
        <p>
          If you’re unhappy with how we’ve handled your data, you can complain to the Information Commissioner’s
          Office:{" "}
          <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener">
            ico.org.uk<span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          or <a href="tel:+443031231113">0303 123 1113</a>.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes",
    body: (
      <p>
        We use analytics only with your consent (see “Cookies and analytics”). If we ever add anything else that
        collects data, we’ll update this page first.
      </p>
    ),
  },
];

/**
 * The privacy notice at /privacy, from "Privacy C — Quiet paper with contents"
 * on the Claude Design canvas "Bintang error + privacy", set on About's red
 * with white type: a short summary, an "On this page" list, then the
 * numbered sections.
 */
export function PrivacyPage() {
  return (
    <main className={styles.page}>
      <SiteHeader variant="page" tone="paper" mark="paper" />
      <div className={styles.wrap}>
        <p className={styles.kicker}>
          UK GDPR · Last updated 7 December 2026
        </p>
        <h1 className={styles.title}>Privacy notice</h1>
        <p className={styles.lede}>
          This website has no forms, and it sets cookies only if you agree to Google Analytics. Below is everything it
          does with your data, and what we do when you get in touch.
        </p>

        <div className={styles.columns}>
          <nav aria-label="On this page" className={styles.toc}>
            <p className={styles.tocLabel} aria-hidden="true">
              On this page
            </p>
            <ol>
              {privacySections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>
                    <span className={styles.num} aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className={styles.body}>
            {privacySections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className={styles.section}>
                <h2 id={`${s.id}-title`} className={styles.h2}>
                  <span className={styles.num} aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {s.title}
                </h2>
                {s.body}
              </section>
            ))}
          </div>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
