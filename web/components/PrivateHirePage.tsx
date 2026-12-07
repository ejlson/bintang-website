import Image from "next/image";
import { PHOTOS_BY_SPOT } from "@/lib/media";
import { groupCancellation, hirePackages, largeGroups, SERVICE_CHARGE } from "@/lib/privateHire";
import { site } from "@/lib/site";
import { FitTitle } from "./FitTitle";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import styles from "./PrivateHirePage.module.css";

/*
 * Private hire & large groups (SPEC.md › Private hire & large groups; option C,
 * "Split", on the "Bintang Private Hire" design canvas). Paper page, ink type.
 * The two ways to book sit side by side, so the large-group cancellation policy
 * plainly belongs to the large-group column and never to whole-room hire.
 */

function mailto(subject: string) {
  return `mailto:${site.email}?subject=${encodeURIComponent(subject)}`;
}

function Actions({ subject, what }: { subject: string; what: string }) {
  return (
    <div className={styles.actions}>
      {/* Drawn like the header's Book button (SiteHeader.module.css .book), as on Contact. */}
      <a href={mailto(subject)} className={styles.book}>
        Enquire <span className="sr-only">about {what} by email</span>
      </a>
      <a href={`tel:${site.phoneIntl}`} className={styles.more}>
        <span className="sr-only">Call </span>
        {site.phone}
      </a>
    </div>
  );
}

export function PrivateHirePage() {
  return (
    <main className={styles.page}>
      <SiteHeader variant="page" tone="ink" mark="ink" currentHref="/contact/private-hire" />

      <div className={styles.head}>
        <h1 className={styles.title}>
          <span className={styles.titleMask}>
            <FitTitle text="Private hire" />
          </span>
          <span className="sr-only"> and large group bookings at Bintang, Kentish Town</span>
        </h1>
        <div className={styles.strap}>
          <p>Two ways to celebrate at Bintang</p>
          <p>Birthdays · corporate · launches · film shoots · receptions</p>
        </div>
      </div>

      <div className={styles.split}>
        <section className={styles.col} aria-labelledby="hire-room">
          <p className={styles.k}>01 · Private hire</p>
          <h2 id="hire-room" className={styles.h2}>
            The whole room
          </h2>
          <div className={styles.photo}>
            <Image
              src={PHOTOS_BY_SPOT.privateHireRoom.src}
              alt={PHOTOS_BY_SPOT.privateHireRoom.alt}
              fill
              loading="eager"
              sizes="(width > 1000px) 48vw, 96vw"
            />
          </div>
          <p className={styles.lead}>
            The space is yours, with the karaoke and over 50,000 songs. Each package is a minimum spend on food and
            drink.
          </p>
          <div>
            <ul className={styles.rows}>
              {hirePackages.map((p) => (
                <li key={p.time} className={styles.row}>
                  <span className={styles.when}>{p.time}</span>
                  <span className={styles.price}>
                    {p.price}
                    <span className="sr-only"> minimum spend</span>
                  </span>
                  <span className={styles.note}>{p.note}</span>
                </li>
              ))}
            </ul>
            <p className={styles.small}>Minimum spend, plus a {SERVICE_CHARGE} discretionary service charge.</p>
          </div>
          <Actions subject="Private hire" what="private hire" />
        </section>

        <section id="large-groups" className={styles.col} aria-labelledby="hire-groups">
          <p className={styles.k}>02 · Large group bookings</p>
          <h2 id="hire-groups" className={styles.h2}>
            Up to {largeGroups.maxGuests} guests
          </h2>
          <div className={styles.photo}>
            <Image
              src={PHOTOS_BY_SPOT.privateHireBuffet.src}
              alt={PHOTOS_BY_SPOT.privateHireBuffet.alt}
              fill
              sizes="(width > 1000px) 48vw, 96vw"
            />
          </div>
          <p className={styles.lead}>
            Our large group area seats up to {largeGroups.maxGuests}, with a shared menu of favourites: starters and
            snacks for the table, then mains to pass around.
          </p>
          <div className={`${styles.row} ${styles.single}`}>
            <span className={styles.when}>Shared set menu</span>
            <span className={styles.price}>
              {largeGroups.pricePerHead} <span className={styles.per}>per head</span>
            </span>
            <span className={styles.note}>
              Vegan, vegetarian, pescatarian, halal and no-pork options. Tell us about allergies before the day.
            </span>
          </div>

          <section className={styles.policy} aria-labelledby="group-cancellation">
            <h3 id="group-cancellation" className={styles.policyTitle}>
              Large group bookings · Cancellation policy
            </h3>
            <p className={styles.policyLead}>
              Plans change. We kindly ask for 3 days’ notice to cancel or change your booking.
            </p>
            <dl className={styles.terms}>
              {groupCancellation.map((r) => (
                <div key={r.when}>
                  <dt>{r.when}</dt>
                  <dd>{r.cost}</dd>
                </div>
              ))}
            </dl>
          </section>

          <Actions subject="Large group booking" what="a large group booking" />
        </section>
      </div>

      <section className={styles.how} aria-labelledby="hire-how">
        <h2 id="hire-how" className={styles.howTitle}>
          How to book
        </h2>
        <p className={styles.howLinks}>
          <a href={`tel:${site.phoneIntl}`}>{site.phone}</a>
          <a href={`mailto:${site.email}`}>{site.email}</a>
        </p>
        <p className={styles.small}>A manager replies within 48 hours.</p>
      </section>

      <SiteFooter />
    </main>
  );
}
