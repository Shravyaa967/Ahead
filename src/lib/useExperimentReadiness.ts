import { useEffect, useRef, useState } from 'react';
import { useFlagsmith, useFlagsmithLoading } from '@flagsmith/flagsmith/react';
import { READINESS_TIMEOUT_MS } from '../config';

type Subscribable = { on?: (event: string, listener: () => void) => () => void };

export type Readiness = 'waiting' | 'ready' | 'control';

/**
 * Latch control on error or timeout. The live experiment hook is mounted only
 * after server flags have arrived, so a failure can never create a false exposure.
 * Passing identity resets the latch when the Lab rotates to a new visitor.
 */
export function useExperimentReadiness(identity: string): Readiness {
  const flagsmith = useFlagsmith();
  const loading = useFlagsmithLoading();
  const [readiness, setReadiness] = useState<Readiness>('waiting');
  const settled = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    settled.current = false;
    setReadiness('waiting');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!settled.current) {
        settled.current = true;
        setReadiness('control');
      }
    }, READINESS_TIMEOUT_MS);
    return () => window.clearTimeout(timer.current);
  }, [identity]);

  useEffect(() => {
    if (settled.current || !loading) return;
    if (loading.error) {
      settled.current = true;
      window.clearTimeout(timer.current);
      setReadiness('control');
      return;
    }
    if (!loading.isFetching && loading.source === 'SERVER') {
      settled.current = true;
      window.clearTimeout(timer.current);
      setReadiness('ready');
    }
  }, [loading]);

  useEffect(() => {
    const on = (flagsmith as unknown as Subscribable).on;
    if (!on) return undefined;
    return on('event', () => {
      if (settled.current || !loading) return;
      if (loading.error) {
        settled.current = true;
        window.clearTimeout(timer.current);
        setReadiness('control');
      } else if (!loading.isFetching && loading.source === 'SERVER') {
        settled.current = true;
        window.clearTimeout(timer.current);
        setReadiness('ready');
      }
    });
  }, [flagsmith, loading]);

  return readiness;
}
