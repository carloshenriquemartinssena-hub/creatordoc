import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Local editing state for a persisted text field. Saves after a short pause
 * and on blur; resets only when the edited record changes (`key`), so a
 * background refetch never overwrites what the person is typing.
 */
export function useAutosave(
  key: string,
  remote: string,
  save: (value: string) => Promise<void>,
  delay = 700,
) {
  const [value, setValue] = useState(remote);
  const saved = useRef(remote);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    setValue(remote);
    saved.current = remote;
    return () => clearTimeout(timer.current);
  }, [key]);

  const flush = useCallback(async (v: string) => {
    clearTimeout(timer.current);
    if (v === saved.current) return;
    const previous = saved.current;
    saved.current = v;
    try {
      await saveRef.current(v);
    } catch (e) {
      saved.current = previous;
      setValue(previous);
      throw e;
    }
  }, []);

  const onChange = (v: string) => {
    setValue(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(v).catch(() => {}), delay);
  };

  return { value, onChange, flush: () => flush(value) };
}
