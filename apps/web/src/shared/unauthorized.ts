type Listener = () => void;

const listeners = new Set<Listener>();

/** Run when an authenticated API call answers 401, so the app can end the session. */
export function onUnauthorized(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyUnauthorized(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}
