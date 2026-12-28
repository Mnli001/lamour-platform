"use client";

import { useSyncExternalStore } from "react";

/*
 * "3D with five friends", chosen on one page and paid for on another. Kept in this browser only: the server is told
 * at the payment, and until then nothing about the gift depends on it.
 */
const KEY = "lamour-five";
const listeners = new Set<() => void>();
let memory = false;

export function readFive(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return memory;
  }
}

export function setFive(on: boolean) {
  memory = on;
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", f);
  };
}

/** Whether the friends' package is chosen in this browser. */
export const useFive = () => useSyncExternalStore(subscribe, readFive, () => false);
