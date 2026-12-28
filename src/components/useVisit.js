import { useEffect, useRef, useState } from 'react';
import { snapshot, changes, mergeChanges } from '../lib/activity';
export function useVisit(id, uid, members, picks, penalty, ready) {
  const key = 'pc27:activity:v1:' + id + ':' + uid;
  const [visit, setVisit] = useState(null);
  const [session, setSession] = useState(0);
  const [wake, setWake] = useState(0);
  const shortResumeUntilRef = useRef(0);
  useEffect(() => {
    let hiddenAt = null;
    const clearShortResume = () => {
      shortResumeUntilRef.current = 0;
    };
    const resume = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      // Keep the recap and dismissal through a quick app switch,
      // while briefly allowing updates that arrived while hidden to merge in.
      if (hiddenAt !== null) {
        if (Date.now() - hiddenAt >= 5 * 60_000) {
          shortResumeUntilRef.current = 0;
          setSession((n) => n + 1);
        } else {
          shortResumeUntilRef.current = Date.now() + 5000;
        }
      }
      hiddenAt = null;
      setWake((n) => n + 1);
    };
    document.addEventListener('visibilitychange', resume);
    document.addEventListener('pointerdown', clearShortResume, true);
    document.addEventListener('keydown', clearShortResume, true);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      document.removeEventListener('pointerdown', clearShortResume, true);
      document.removeEventListener('keydown', clearShortResume, true);
    };
  }, []);
  useEffect(() => {
    if (!ready || !id || !members.some((m) => m.uid === uid)) return;
    const timer = setTimeout(() => {
      try {
        if (document.hidden) return;
        const now = snapshot(members, picks, penalty);
        const old = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify(now));
        const inShortResume = Date.now() <= shortResumeUntilRef.current;
        setVisit((last) => {
          if (last?.key === key && session === last.session) {
            if (!inShortResume) return last;
            const merged = mergeChanges(last.items, changes(old, now, picks, uid));
            if (!merged.changed) return last;
            shortResumeUntilRef.current = 0;
            return {
              ...last,
              time: Date.now(),
              ranks: Object.keys(last.ranks).length ? last.ranks : old?.ranks || {},
              items: merged.items,
            };
          }
          return {
            key,
            session,
            time: Date.now(),
            ranks: old?.ranks || {},
            items: changes(old, now, picks, uid),
          };
        });
      } catch {
        /* Private browsers may disable visit comparisons. */
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [key, id, uid, members, picks, penalty, ready, session, wake]);
  return visit?.key === key ? visit : { ranks: {}, items: [] };
}
