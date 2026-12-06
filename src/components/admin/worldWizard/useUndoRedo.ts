import { useCallback, useEffect, useRef, useState } from 'react';

export interface UndoRedoApi<T> {
  state: T;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  reset: (initial: T) => void;
  commit: (next: T | ((prev: T) => T)) => void;
  setTransient: (next: T | ((prev: T) => T)) => void;
  beginTransaction: () => void;
  endTransaction: () => void;
  undo: () => T | null;
  redo: () => T | null;
}

const MAX_HISTORY = 60;

export function useUndoRedo<T>(initialState: T, cloneFn: (v: T) => T = (v) => structuredClone(v)): UndoRedoApi<T> {
  const [past, setPast] = useState<T[]>([]);
  const [present, setPresent] = useState<T>(() => cloneFn(initialState));
  const [future, setFuture] = useState<T[]>([]);

  const presentRef = useRef(present);
  presentRef.current = present;
  const pastRef = useRef(past);
  pastRef.current = past;
  const futureRef = useRef(future);
  futureRef.current = future;

  const txStartRef = useRef<T | null>(null);

  const reset = useCallback(
    (next: T) => {
      txStartRef.current = null;
      const cloned = cloneFn(next);
      setPast([]);
      setPresent(cloned);
      setFuture([]);
    },
    [cloneFn]
  );

  const commit = useCallback(
    (nextOrUpdater: T | ((prev: T) => T)) => {
      const prev = presentRef.current;
      const resolved =
        typeof nextOrUpdater === 'function'
          ? (nextOrUpdater as (p: T) => T)(prev)
          : nextOrUpdater;
      setPast((p) => {
        const nextPast = [...p, cloneFn(prev)];
        return nextPast.length > MAX_HISTORY ? nextPast.slice(nextPast.length - MAX_HISTORY) : nextPast;
      });
      setPresent(cloneFn(resolved));
      setFuture([]);
    },
    [cloneFn]
  );

  const setTransient = useCallback(
    (nextOrUpdater: T | ((prev: T) => T)) => {
      setPresent((prev) => {
        const resolved =
          typeof nextOrUpdater === 'function'
            ? (nextOrUpdater as (p: T) => T)(prev)
            : nextOrUpdater;
        return resolved;
      });
    },
    []
  );

  const beginTransaction = useCallback(() => {
    if (!txStartRef.current) {
      txStartRef.current = cloneFn(presentRef.current);
    }
  }, [cloneFn]);

  const endTransaction = useCallback(() => {
    const startSnap = txStartRef.current;
    txStartRef.current = null;
    if (!startSnap) return;
    const currentSnap = presentRef.current;
    if (JSON.stringify(startSnap) === JSON.stringify(currentSnap)) return;
    setPast((p) => {
      const nextPast = [...p, startSnap];
      return nextPast.length > MAX_HISTORY ? nextPast.slice(nextPast.length - MAX_HISTORY) : nextPast;
    });
    setFuture([]);
  }, []);

  const undo = useCallback((): T | null => {
    txStartRef.current = null;
    const p = pastRef.current;
    if (p.length === 0) return null;
    const previous = p[p.length - 1];
    const current = presentRef.current;
    setPast(p.slice(0, -1));
    setPresent(cloneFn(previous));
    setFuture((f) => [cloneFn(current), ...f].slice(0, MAX_HISTORY));
    return previous;
  }, [cloneFn]);

  const redo = useCallback((): T | null => {
    txStartRef.current = null;
    const f = futureRef.current;
    if (f.length === 0) return null;
    const next = f[0];
    const current = presentRef.current;
    setFuture(f.slice(1));
    setPresent(cloneFn(next));
    setPast((p) => [...p, cloneFn(current)].slice(-MAX_HISTORY));
    return next;
  }, [cloneFn]);

  return {
    state: present,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoCount: past.length,
    redoCount: future.length,
    reset,
    commit,
    setTransient,
    beginTransaction,
    endTransaction,
    undo,
    redo,
  };
}

export function useUndoRedoHotkeys(onUndo: () => void, onRedo: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        onUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        onRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onUndo, onRedo, enabled]);
}
