import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import PrivateHire, { metadata } from "@/app/contact/private-hire/page";
import sitemap from "@/app/sitemap";
import { groupCancellation, hirePackages, largeGroups, SERVICE_CHARGE } from "@/lib/privateHire";
import { SITE_URL } from "@/lib/seo";
import { site } from "@/lib/site";

const hireColumn = () => screen.getByRole("region", { name: "The whole room" });
const groupsColumn = () => screen.getByRole("region", { name: `Up to ${largeGroups.maxGuests} guests` });
const subjectOf = (href: string) => new URLSearchParams(href.split("?")[1]).get("subject");

describe("Private hire page", () => {
  it("has one h1 naming private hire and large group bookings", () => {
    render(<PrivateHire />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      /^Private hire\s*and large group bookings at Bintang, Kentish Town$/,
    );
  });

  it("has the two booking columns, numbered, then How to book", () => {
    render(<PrivateHire />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "The whole room",
      "Up to 26 guests",
      "How to book",
    ]);
    expect(hireColumn()).toHaveTextContent("01 · Private hire");
    expect(groupsColumn()).toHaveTextContent("02 · Large group bookings");
    expect(groupsColumn()).toHaveAttribute("id", "large-groups");
  });

  it("lists the three hire packages with their minimum spends and the service charge", () => {
    render(<PrivateHire />);
    const hire = hireColumn();
    const rows = within(hire).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(hirePackages.map((p) => p.price)).toEqual(["£1,000", "£2,200", "£1,200"]);
    hirePackages.forEach((p, i) => {
      expect(rows[i]).toHaveTextContent(p.time);
      expect(rows[i]).toHaveTextContent(`${p.price} minimum spend`);
      expect(rows[i]).toHaveTextContent(p.note);
    });
    expect(SERVICE_CHARGE).toBe("12.5%");
    expect(hire).toHaveTextContent("plus a 12.5% discretionary service charge");
  });

  it("prices large groups per head, with the dietary options", () => {
    render(<PrivateHire />);
    const groups = groupsColumn();
    expect(groups).toHaveTextContent("£47 per head");
    expect(groups).toHaveTextContent("seats up to 26");
    expect(groups).toHaveTextContent("Vegan, vegetarian, pescatarian, halal and no-pork options");
  });

  it("lists the large-group cancellation policy as term/definition rows", () => {
    render(<PrivateHire />);
    const policy = screen.getByRole("region", { name: "Large group bookings · Cancellation policy" });
    const rows = [...policy.querySelectorAll("dl > div")].map((d) => [
      d.querySelector("dt")?.textContent,
      d.querySelector("dd")?.textContent,
    ]);
    expect(rows).toEqual([
      ["3 days’ notice or more", "No fee"],
      ["Less than 3 days", "£20 per person"],
      ["On the day", "Full menu price"],
    ]);
    expect(rows).toEqual(groupCancellation.map((r) => [r.when, r.cost]));
  });

  it("keeps the cancellation policy in the large-group column, never beside the hire packages", () => {
    const { container } = render(<PrivateHire />);
    const policy = screen.getByRole("heading", { name: "Large group bookings · Cancellation policy" });
    expect(container.querySelector("#large-groups")).toContainElement(policy);
    expect(hireColumn()).not.toContainElement(policy);
    expect(hireColumn()).not.toHaveTextContent(/cancel/i);
    expect(hireColumn()).not.toHaveTextContent("£20 per person");
    expect(screen.getAllByRole("heading", { name: /Cancellation policy/ })).toHaveLength(1);
  });

  it("enquires by email with a subject for each kind of booking", () => {
    render(<PrivateHire />);
    const hireEnquire = within(hireColumn()).getByRole("link", { name: /Enquire/ });
    const groupEnquire = within(groupsColumn()).getByRole("link", { name: /Enquire/ });
    for (const a of [hireEnquire, groupEnquire]) {
      expect(a.getAttribute("href")!.startsWith(`mailto:${site.email}?`)).toBe(true);
      // Drawn like the header's Book button: a single frame, not the cinematic button with side rules.
      expect(a).not.toHaveClass("cine-book");
      expect(a.querySelector(".cine-frame")).toBeNull();
      expect(a).not.toHaveAttribute("target");
    }
    expect(subjectOf(hireEnquire.getAttribute("href")!)).toBe("Private hire");
    expect(subjectOf(groupEnquire.getAttribute("href")!)).toBe("Large group booking");
    expect(hireEnquire).toHaveAccessibleName(/^Enquire\s*about private hire by email$/);
    expect(groupEnquire).toHaveAccessibleName(/^Enquire\s*about a large group booking by email$/);
  });

  it("offers a phone link in each column and phone + email under How to book", () => {
    render(<PrivateHire />);
    for (const col of [hireColumn(), groupsColumn()]) {
      const tel = within(col).getByRole("link", { name: new RegExp(`Call\\s*${site.phone}`) });
      expect(tel).toHaveAttribute("href", `tel:${site.phoneIntl}`);
    }
    const how = screen.getByRole("region", { name: "How to book" });
    expect(within(how).getByRole("link", { name: site.phone })).toHaveAttribute("href", `tel:${site.phoneIntl}`);
    expect(within(how).getByRole("link", { name: site.email })).toHaveAttribute("href", `mailto:${site.email}`);
  });

  it("marks Private hire current in the header", () => {
    render(<PrivateHire />);
    const current = screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/contact/private-hire"]);
  });

  it("sets its canonical with pageMeta and is listed in the sitemap", () => {
    expect(metadata.alternates?.canonical).toBe("/contact/private-hire");
    expect(metadata.openGraph).toMatchObject({ url: "/contact/private-hire" });
    expect(sitemap().find((e) => e.url === `${SITE_URL}/contact/private-hire`)).toBeDefined();
  });
});
