import { ProviderNotRegisteredError, type HealthDataProvider } from '@health-pulse/core';
import type { AppConfig } from '../config.js';
import { isProviderConfigured } from '../config.js';
import { GarminPersonalApiProvider } from './garmin-personal.js';
import { createGarminProvider } from './garmin.js';
import { createStubGarmin, createStubYazio } from './stub-provider.js';
import { createYazioProvider } from './yazio.js';

export class ProviderRegistry {
  private readonly providers = new Map<string, HealthDataProvider>();

  constructor(config: AppConfig) {
    const useStubYazio =
      config.providerMode === 'stub' ||
      (config.providerMode === 'auto' && !isProviderConfigured(config.providers.yazio));
    this.register(useStubYazio ? createStubYazio() : createYazioProvider(config.providers.yazio));

    this.register(
      config.providerMode === 'stub'
        ? createStubGarmin()
        : config.providerMode === 'real'
          ? createGarminProvider(config.providers.garmin)
          : new GarminPersonalApiProvider(config.garminPersonalBaseUrl),
    );
  }

  register(provider: HealthDataProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: string): HealthDataProvider {
    const provider = this.providers.get(id);
    if (!provider) throw new ProviderNotRegisteredError(id);
    return provider;
  }

  getGarminPersonal(): GarminPersonalApiProvider | null {
    const provider = this.providers.get('garmin');
    return provider instanceof GarminPersonalApiProvider ? provider : null;
  }

  list(): Array<{ id: string; displayName: string; supportedMetrics: readonly string[]; mode: 'stub' | 'real' | 'api_key' }> {
    return [...this.providers.values()].map((p) => ({
      id: p.id,
      displayName: p.displayName,
      supportedMetrics: p.supportedMetrics,
      mode: p instanceof GarminPersonalApiProvider ? 'api_key' : p.displayName.includes('(stub)') ? 'stub' : 'real',
    }));
  }
}
