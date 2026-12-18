import { useCallback, useEffect, useRef, useState } from 'react';

export async function api(path, { method = 'GET', body, signal } = {}) {
  const payload = body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body);
  const response = await fetch(`/api${path}`, {
    method, body: payload, signal, credentials: 'same-origin',
    headers: typeof payload === 'string' ? { 'Content-Type': 'application/json' } : undefined
  });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.error ?? 'Could not reach PartRelay. Try again.');
    error.status = response.status;
    error.details = result?.details;
    const retryAfter = response.headers.get('Retry-After');
    if (retryAfter) error.retryAfterMs = Number.isFinite(Number(retryAfter))
      ? Number(retryAfter) * 1000 : Math.max(0, new Date(retryAfter).getTime() - Date.now());
    if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('partrelay-session-expired'));
    throw error;
  }
  return result;
}

export function useResource(path, { live = false } = {}) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({ data: null, error: null, pending: true });
  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    let timer;
    let failures = 0;
    let nextAllowed = 0;
    setState(previous => previous.path === path
      ? { ...previous, pending: true } : { data: null, pending: true, error: null, path });
    const schedule = () => {
      window.clearTimeout(timer);
      if (live && !controller.signal.aborted) timer = window.setTimeout(refreshVisible, Math.max(5000, nextAllowed - Date.now()));
    };
    async function load() {
      if (running || controller.signal.aborted || Date.now() < nextAllowed) return;
      running = true;
      try {
        const data = await api(path, { signal: controller.signal });
        failures = 0;
        nextAllowed = Date.now() + 5000;
        if (!controller.signal.aborted) setState({ data, error: null, pending: false, path, lastUpdated: new Date().toISOString(), stale: false });
      } catch (error) {
        failures += 1;
        nextAllowed = Date.now() + Math.max(error.retryAfterMs || 0, Math.min(60000, 5000 * 2 ** Math.min(failures, 4)));
        if (!controller.signal.aborted) setState(previous => previous.path === path && previous.data !== null
          ? { ...previous, stale: true, error, pending: false } : { data: null, error, pending: false, path });
      } finally {
        running = false;
        schedule();
      }
    }
    function refreshVisible() {
      if (document.visibilityState === 'visible' && Date.now() >= nextAllowed) load();
      else schedule();
    }
    load();
    if (!live) return () => controller.abort();
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [path, version, live]);
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  return { ...(state.path === path ? state : { data: null, error: null, pending: true }), refresh };
}

export function useAction(after) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const confirm = async (operation, success) => {
    if (running.current) return null;
    running.current = true;
    setPending(true);
    setError(null);
    setMessage('');
    try {
      const result = await operation();
      setMessage(typeof success === 'function' ? success(result) : success ?? '');
      after?.(result);
      return result;
    } catch (failure) {
      setError(failure);
      return null;
    } finally {
      running.current = false;
      setPending(false);
    }
  };
  return { pending, error, message, confirm };
}
