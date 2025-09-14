import { Init, Inject, Provide } from '@midwayjs/decorator';

import { OpenOceanProvider } from '../implementations/openocean.provider';
import { IDexProvider } from '../interfaces/dex-provider.interface';

import { PROVIDER_CONFIGS, ProviderConfig } from './provider.config';

@Provide()
export class ProviderRegistry {
  private providers: Map<string, IDexProvider> = new Map();
  private configs: Map<string, ProviderConfig> = new Map();

  @Inject()
  openOceanProvider: OpenOceanProvider;

  @Init()
  async init() {
    // 加载配置
    PROVIDER_CONFIGS.forEach(config => {
      this.configs.set(config.name, config);
    });

    // 注册提供商
    this.registerProvider(this.openOceanProvider);
  }

  registerProvider(provider: IDexProvider): void {
    const config = this.configs.get(provider.name);

    if (!config) {
      throw new Error(`No configuration found for provider: ${provider.name}`);
    }

    if (config.enabled) {
      this.providers.set(provider.name, provider);
      console.log(
        `Registered DEX provider: ${provider.name} v${provider.version}`
      );
    }
  }

  getProvider(name: string): IDexProvider | undefined {
    return this.providers.get(name);
  }

  getEnabledProviders(): IDexProvider[] {
    return Array.from(this.providers.values()).filter(provider => {
      const config = this.configs.get(provider.name);
      return config?.enabled ?? false;
    });
  }

  getProvidersForChain(chainId: number): IDexProvider[] {
    return this.getEnabledProviders().filter(provider =>
      provider.isChainSupported(chainId)
    );
  }
}
