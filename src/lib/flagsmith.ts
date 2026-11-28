import { createFlagsmithInstance } from '@flagsmith/flagsmith';
import type { IFlagsmith, IInitConfig } from '@flagsmith/flagsmith';
import { getIdentity } from './identity';

const key = import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY?.trim() ?? '';
export const hasFlagsmithKey = key.length > 0;
export const isDevBuild = import.meta.env.DEV;

const noop = () => undefined;

// Only used when no environment key is configured. It has no events pipeline
// and no flags, so a local visitor can never be enrolled or measured.
const localClient = {
  initialised: true,
  loadingState: { error: null, isFetching: false, isLoading: false, source: 'SERVER' },
  eventsEnabled: false,
  getAllFlags: () => ({}),
  getValue: () => null,
  hasFeature: () => false,
  getTrait: () => undefined,
  getContext: () => ({ identity: { identifier: getIdentity(), traits: {} } }),
  on: noop,
  log: noop,
  init: async () => undefined,
  identify: async () => undefined,
  trackEvent: noop,
  flushEvents: async () => undefined,
  getExperimentFlag: () => null,
  _trigger: null,
  _triggerLoadingState: null,
} as unknown as IFlagsmith;

// One instance for the whole app: flags, exposure and product events all use
// the same identity. The client is created before React so the provider can
// install its loading-state listeners before init() starts.
export const client: IFlagsmith = hasFlagsmithKey ? createFlagsmithInstance() : localClient;

export const flagsmithOptions: IInitConfig | undefined = hasFlagsmithKey
  ? {
      environmentID: key,
      identity: getIdentity(),
      enableEvents: true,
      ...(import.meta.env.VITE_FLAGSMITH_API_URL?.trim()
        ? { api: import.meta.env.VITE_FLAGSMITH_API_URL.trim() }
        : {}),
      ...(import.meta.env.VITE_FLAGSMITH_EVENTS_URL?.trim()
        ? {
            eventProcessorConfig: {
              eventsApiUrl: import.meta.env.VITE_FLAGSMITH_EVENTS_URL.trim(),
            },
          }
        : {}),
    }
  : undefined;
