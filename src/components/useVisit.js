import { useEffect, useState } from 'react';
import { snapshot, changes } from '../lib/activity';
export function useVisit(id, uid, members, picks, penalty, ready) {
  const key = 'pc27:activity:v1:' + id + ':' + uid;
  const [visit, setVisit] = useState(null);
  const [session, setSession] = useState(0);
  const [wake, setWake] = useState(0);
  useEffect(() => {
    let hiddenAt = null;
    const resume = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      // Keep the recap and dismissal through a quick app switch.
      if (hiddenAt !== null && Date.now() - hiddenAt >= 5 * 60_000) setSession((n) => n + 1);
      hiddenAt = null;
      setWake((n) => n + 1);
    };
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, []);
  useEffect(() => {
    if (!ready || !id || !members.some((m) => m.uid === uid)) return;
    const timer = setTimeout(() => {
      try {
        if (document.hidden) return;
        const now = snapshot(members, picks, penalty);
        const old = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify(now));
        setVisit((last) =>
          last?.key === key && session === last.session
            ? last
            : {
                key,
                session,
                time: Date.now(),
                ranks: old?.ranks || {},
                items: changes(old, now, picks, uid),
              },
        );
      } catch {
        /* Private browsers may disable visit comparisons. */
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [key, id, uid, members, picks, penalty, ready, session, wake]);
  return visit?.key === key ? visit : { ranks: {}, items: [] };
}
