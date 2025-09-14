import { Inject, Provide } from '@midwayjs/core';
import _ from 'lodash';

import { PaginationDTO } from '../common/common.dto';
import { ProviderRegistry } from '../dex-provider/registry/provider.registry';

import { ChainQueryDTO } from './chain.dto';

export interface ChainInfo {
  id: number;
  name: string;
  symbol: string;
  rpcUrl: string;
  blockExplorer: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  enabled: boolean;
  priority: number;
}

export const SUPPORTED_CHAINS: ChainInfo[] = [
  {
    id: 1,
    name: 'Ethereum',
    symbol: 'ETH',
    rpcUrl: 'https://mainnet.infura.io/v3/',
    blockExplorer: 'https://etherscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
    enabled: true,
    priority: 1,
  },
  {
    id: 56,
    name: 'BNB Smart Chain',
    symbol: 'BSC',
    rpcUrl: 'https://bsc-dataseed.binance.org/',
    blockExplorer: 'https://bscscan.com',
    nativeCurrency: {
      name: 'BNB',
      symbol: 'BNB',
      decimals: 18,
    },
    enabled: true,
    priority: 2,
  },
  {
    id: 137,
    name: 'Polygon',
    symbol: 'MATIC',
    rpcUrl: 'https://polygon-rpc.com/',
    blockExplorer: 'https://polygonscan.com',
    nativeCurrency: {
      name: 'MATIC',
      symbol: 'MATIC',
      decimals: 18,
    },
    enabled: true,
    priority: 3,
  },
  {
    id: 43114,
    name: 'Avalanche',
    symbol: 'AVAX',
    rpcUrl: 'https://api.avax.network/ext/bc/C/rpc',
    blockExplorer: 'https://snowtrace.io',
    nativeCurrency: {
      name: 'Avalanche',
      symbol: 'AVAX',
      decimals: 18,
    },
    enabled: true,
    priority: 4,
  },
  {
    id: 42161,
    name: 'Arbitrum One',
    symbol: 'ARB',
    rpcUrl: 'https://arb1.arbitrum.io/rpc',
    blockExplorer: 'https://arbiscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
    enabled: true,
    priority: 5,
  },
  {
    id: 10,
    name: 'Optimism',
    symbol: 'OP',
    rpcUrl: 'https://mainnet.optimism.io',
    blockExplorer: 'https://optimistic.etherscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
    enabled: true,
    priority: 6,
  },
];

@Provide()
export class ChainService {
  @Inject()
  providerRegistry: ProviderRegistry;

  findChains(query: ChainQueryDTO, pagination: PaginationDTO) {
    const limitNum = Number(pagination.limit);
    const limit = Number.isNaN(limitNum) ? 10 : limitNum;
    const filters: Array<(chain: ChainInfo) => boolean> = [
      chain =>
        pagination.cursor ? String(chain.id) > pagination.cursor : true,
    ];
    const originChains = _.cloneDeep(SUPPORTED_CHAINS);
    if (query.provider) {
      // 如果指定了渠道商，获取该渠道商支持的链
      const provider = this.providerRegistry.getProvider(query.provider);
      if (!provider) {
        throw new Error(`Provider '${query.provider}' not found`);
      }
      // 过滤出渠道商支持的链
      filters.push(chain => provider.isChainSupported(chain.id));
    }

    if (query.symbol) {
      filters.push(
        chain =>
          chain.symbol.toLowerCase().includes(query.symbol!.toLowerCase()) ||
          chain.name.toLowerCase().includes(query.symbol!.toLowerCase())
      );
    }

    const result = _.chain(originChains)
      .filter(chain => _.every(filters, filter => filter(chain)))
      .sortBy('chainId')
      .slice(0, limit)
      .value();
    const latestItem =
      result.length && result.length === limit
        ? result[result.length - 1]
        : null;

    const next = latestItem?.id ?? null;
    return {
      result,
      next,
    };
  }
}
