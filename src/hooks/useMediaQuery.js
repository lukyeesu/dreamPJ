import { useEffect, useState } from 'react';

/**
 * SSR/JSDOM-safe responsive media query hook.
 * Lets views render only Mobile cards OR Desktop table instead of mounting both DOM trees.
 */
export function useMediaQuery(query, defaultValue = true) {
  const getMatch = () => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return defaultValue;
    }
    try {
      return window.matchMedia(query).matches;
    } catch {
      return defaultValue;
    }
  };

  const [matches, setMatches] = useState(getMatch);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(query);
    const onChange = (event) => setMatches(event.matches);
    setMatches(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener?.(onChange);
    return () => mql.removeListener?.(onChange);
  }, [query]);

  return matches;
}

export default useMediaQuery;
