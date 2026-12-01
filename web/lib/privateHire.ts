/**
 * Private hire and large group bookings (/contact/private-hire). Facts from the
 * old site's /private-hires and /large-group-bookings pages (read 1 Dec 2026).
 * Both are booked by phone or email with a manager, not on OpenTable.
 */

export type HirePackage = { time: string; price: string; note: string };

/** Whole-room hire: minimum spends, plus the service charge below. */
export const hirePackages: HirePackage[] = [
  { time: "5:00 – 7:00pm", price: "£1,000", note: "Karaoke included" },
  { time: "6:00 – 11:00pm", price: "£2,200", note: "Most popular · karaoke included" },
  { time: "8:30 – 11:00pm", price: "£1,200", note: "Karaoke for the rest of the evening" },
];

export const SERVICE_CHARGE = "12.5%";

export const largeGroups = {
  maxGuests: 26,
  pricePerHead: "£47",
};

/**
 * Cancellation policy — LARGE GROUP BOOKINGS ONLY. Shown inside the large-group
 * section under its own heading, never beside the private-hire packages.
 * "No fee" with 3 days' notice is the plain reading of the old wording.
 */
export const groupCancellation = [
  { when: "3 days’ notice or more", cost: "No fee" },
  { when: "Less than 3 days", cost: "£20 per person" },
  { when: "On the day", cost: "Full menu price" },
] as const;
