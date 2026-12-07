"use client";

import { useSyncExternalStore } from "react";
import { consentSnapshot, readDismissed, subscribeConsent } from "./consent";

const subscribe = (onChange: () => void) => subscribeConsent(onChange);
// Storage doesn't exist when pages are prerendered: `undefined` means "not read yet".
const getServerConsent = () => undefined;
const getServerDismissed = () => false;

/**
 * The visitor's answer (lib/consent), kept in step with the banner, the
 * privacy page's control and other tabs: a record, null (not asked yet), or
 * undefined during server render and hydration.
 */
export function useConsent() {
  return useSyncExternalStore(subscribe, consentSnapshot, getServerConsent);
}

/** Whether the banner was closed with × this visit. */
export function useDismissed(): boolean {
  return useSyncExternalStore(subscribe, readDismissed, getServerDismissed);
}
