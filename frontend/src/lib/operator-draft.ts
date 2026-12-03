import { useCallback, useEffect, useState, type SetStateAction } from "react";

function readDraft<T>(key: string, empty: T): T {
  try {
    const saved = sessionStorage.getItem(key);
    return saved === null ? empty : JSON.parse(saved) as T;
  } catch {
    return empty;
  }
}

// Same window and server, with a separate workspace for each operator.
export function useOperatorDraft<T>(key: string, empty: T) {
  const [entry, setEntry] = useState(() => ({ key, value: readDraft(key, empty) }));
  const current = entry.key === key ? entry : { key, value: readDraft(key, empty) };
  if (entry !== current) setEntry(current);

  useEffect(() => {
    if (entry.key !== key) return;
    try {
      sessionStorage.setItem(entry.key, JSON.stringify(entry.value));
    } catch {
      // While this page is open the draft remains in memory.
    }
  }, [key, entry]);

  const setDraft = useCallback((next: SetStateAction<T>) => setEntry((previous) => {
    if (previous.key !== key) return previous;
    const value = typeof next === "function" ? (next as (value: T) => T)(previous.value) : next;
    return Object.is(value, previous.value) ? previous : { key, value };
  }), [key]);
  return [current.value, setDraft] as const;
}
