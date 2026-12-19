import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { warnBeforeUnload } from '@/platform/before-unload';

type Guard = {
  /** Is something unsaved on screen? (a ref, so a tab press can ask without waiting for a render) */
  isDirty: () => boolean;
  /** Runs `go` now, or after the owner says "leave without saving". */
  leave: (go: () => void) => void;
  register: (dirty: boolean, discard: () => void) => void;
  warning: boolean;
  confirmLeave: () => void;
  stay: () => void;
};

const GuardContext = createContext<Guard | null>(null);

/** Leaving a screen with unsaved changes asks first; the same for the tab bar and for closing the page. */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const dirtyRef = useRef(false);
  const discardRef = useRef<() => void>(() => undefined);
  const goRef = useRef<(() => void) | null>(null);
  const [warning, setWarning] = useState(false);
  const [dirty, setDirty] = useState(false);

  const register = useCallback((d: boolean, discard: () => void) => {
    dirtyRef.current = d;
    discardRef.current = discard;
    setDirty(d);
  }, []);
  const leave = useCallback((go: () => void) => {
    if (!dirtyRef.current) return go();
    goRef.current = go;
    setWarning(true);
  }, []);
  const confirmLeave = useCallback(() => {
    const go = goRef.current;
    goRef.current = null;
    setWarning(false);
    discardRef.current();
    dirtyRef.current = false;
    setDirty(false);
    go?.();
  }, []);
  const stay = useCallback(() => {
    goRef.current = null;
    setWarning(false);
  }, []);

  useEffect(() => warnBeforeUnload(dirty), [dirty]);

  const value = useMemo<Guard>(() => ({ isDirty: () => dirtyRef.current, leave, register, warning, confirmLeave, stay }), [leave, register, warning, confirmLeave, stay]);
  return <GuardContext.Provider value={value}>{children}</GuardContext.Provider>;
}

export function useUnsaved(): Guard {
  const g = useContext(GuardContext);
  if (!g) throw new Error('useUnsaved must be used inside UnsavedProvider');
  return g;
}

/** Without a provider (tests, previews) nothing is guarded. */
export function useUnsavedOptional(): Guard | null {
  return useContext(GuardContext);
}

/** An editor tells the guard whether it has unsaved changes, and how to throw them away. */
export function useUnsavedChanges(dirty: boolean, discard: () => void): void {
  const register = useContext(GuardContext)?.register;
  const discardRef = useRef(discard);
  useEffect(() => {
    discardRef.current = discard;
  });
  useEffect(() => {
    if (!register) return;
    register(dirty, () => discardRef.current());
    return () => register(false, () => undefined);
  }, [register, dirty]);
}
