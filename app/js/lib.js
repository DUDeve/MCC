// One place for the UI library imports, so views stay short.
import { h, render } from 'preact';
import htm from 'htm';

export { h, render };
export { useState, useEffect, useMemo, useCallback, useRef } from 'preact/hooks';
export const html = htm.bind(h);

// A tiny global store: get(), set(patch) and a hook that re-renders on change.
import { useEffect as _useEffect, useState as _useState } from 'preact/hooks';

export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      listeners.forEach((fn) => fn(state));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function useStore(store) {
  const [, force] = _useState(0);
  _useEffect(() => store.subscribe(() => force((n) => n + 1)), [store]);
  return store.get();
}

export function cls(...parts) {
  return parts.filter(Boolean).join(' ');
}
