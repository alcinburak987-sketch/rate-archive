import { useEffect, useState } from 'react';

// Runs load() every time the key changes and keeps the last finished result,
// so the page can show the old value while the new one is on its way.
// A null key means "do not ask now".
export function useRequest(key, load) {
  const [settled, setSettled] = useState({ key: null });

  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    // A newer request wins: the cleanup aborts this one, and a late answer is ignored.
    const finish = (result) => { if (!controller.signal.aborted) setSettled({ key, ...result }); };
    load(controller.signal).then((data) => finish({ data }), (error) => finish({ error }));
    return () => controller.abort();
    // load is rebuilt on every render; the key already describes everything it reads.
  }, [key]);

  return { data: settled.data, error: settled.error, loading: key !== null && settled.key !== key };
}
