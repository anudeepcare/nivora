// Shared by the research views for the lifetime of the browser session.
// Only user interactions update this selection.
export const selectedEnds = new Map<string, string>();
export const listeners = new Set<() => void>();
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
