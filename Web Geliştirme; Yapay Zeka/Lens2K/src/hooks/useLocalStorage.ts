import { useCallback, useState } from "react";

/** Persist JSON state safely in `localStorage`, never throwing on quota or private-mode locks. */
export function useLocalStorage<T>(key: string, initialValue: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    } catch {
      // Fallback safely if localStorage is blocked or malformed
    }
    return initialValue;
  });

  const updateValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // Ignore storage write restriction cleanly
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, updateValue];
}
