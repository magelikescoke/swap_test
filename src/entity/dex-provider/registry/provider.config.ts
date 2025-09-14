export interface ProviderConfig {
  name: string;
  enabled: boolean;
  priority: number;
  config?: Record<string, any>;
}

export const PROVIDER_CONFIGS: ProviderConfig[] = [
  {
    name: 'OpenOcean',
    enabled: true,
    priority: 1,
    config: {
      timeout: 30000,
      retries: 3,
    },
  },
];

export { SUPPORTED_CHAINS, ChainService } from '../../chain/chain.service';
