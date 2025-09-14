import { Inject, Provide } from '@midwayjs/decorator';

import { RedisLockService } from '../../utils/redis-lock.service';

import {
  GasPriceInfo,
  QuoteRequest,
  QuoteResponse,
  SwapRequest,
  SwapResponse,
  TokenInfo,
} from './interfaces/dex-provider.interface';
import { ProviderRegistry } from './registry/provider.registry';

export interface AggregatedQuote extends QuoteResponse {
  provider: string;
  estimatedReturnUSD?: number;
}

@Provide()
export class DexService {
  @Inject()
  providerRegistry: ProviderRegistry;

  @Inject()
  redisLockService: RedisLockService;

  private readonly GAS_PRICE_CACHE_TTL = 60; // Gas价格缓存60秒

  async getTokenList(
    chainId: number,
    providerName?: string
  ): Promise<TokenInfo[]> {
    const provider = providerName
      ? this.providerRegistry.getProvider(providerName)
      : this.providerRegistry.getProvidersForChain(chainId)[0];

    if (!provider) {
      throw new Error(`No provider available for chain ${chainId}`);
    }

    return provider.getTokenList(chainId);
  }

  async getGasPrice(
    chainId: number,
    providerName?: string
  ): Promise<GasPriceInfo> {
    const provider = providerName
      ? this.providerRegistry.getProvider(providerName)
      : this.providerRegistry.getProvidersForChain(chainId)[0];

    if (!provider) {
      throw new Error(`No provider available for chain ${chainId}`);
    }

    // 使用 provider 名称构建缓存键
    const cacheKey = `gas_price:${chainId}:${provider.name}`;
    const lockKey = `${cacheKey}:lock`;

    const result = await this.redisLockService.executeWithLock<GasPriceInfo>(
      lockKey,
      async () => {
        // 从 provider 获取 gas price
        return await provider.getGasPrice(chainId);
      },
      {
        cacheKey,
        cacheTTL: this.GAS_PRICE_CACHE_TTL,
      }
    );

    if (!result.data) {
      throw new Error(
        `Failed to fetch gas price for chain ${chainId} from ${provider.name}`
      );
    }

    return result.data;
  }

  async getBestQuote(
    chainId: number,
    request: QuoteRequest
  ): Promise<AggregatedQuote> {
    const providers = this.providerRegistry.getProvidersForChain(chainId);

    if (providers.length === 0) {
      throw new Error(`No providers available for chain ${chainId}`);
    }

    const quotes = await Promise.allSettled(
      providers.map(async provider => {
        const quote = await provider.getQuote(chainId, request);
        return {
          ...quote,
          provider: provider.name,
        } as AggregatedQuote;
      })
    );

    const successfulQuotes = quotes
      .filter(
        (result): result is PromiseFulfilledResult<AggregatedQuote> =>
          result.status === 'fulfilled'
      )
      .map(result => result.value);

    if (successfulQuotes.length === 0) {
      throw new Error('All providers failed to provide quotes');
    }

    // 选择输出金额最大的报价
    return successfulQuotes.reduce((best, current) =>
      parseFloat(current.outAmount) > parseFloat(best.outAmount)
        ? current
        : best
    );
  }

  async getAllQuotes(
    chainId: number,
    request: QuoteRequest
  ): Promise<AggregatedQuote[]> {
    const providers = this.providerRegistry.getProvidersForChain(chainId);

    if (providers.length === 0) {
      throw new Error(`No providers available for chain ${chainId}`);
    }

    const quotes = await Promise.allSettled(
      providers.map(async provider => {
        // 如果请求中没有 gasPriceDecimals，每个渠道商获取自己的 gasPrice
        const finalRequest = { ...request };
        if (!request.gasPriceDecimals) {
          try {
            // 使用带缓存的 getGasPrice 方法
            const gasPriceInfo = await this.getGasPrice(chainId, provider.name);
            // 使用 standard gas price 并转换为字符串
            finalRequest.gasPriceDecimals = gasPriceInfo.standard.toString();
          } catch (error) {
            console.warn(
              `Failed to get gas price from ${provider.name}:`,
              error
            );
            // 如果获取 gasPrice 失败，继续使用原始请求（让 provider 自己处理）
          }
        }

        const quote = await provider.getQuote(chainId, finalRequest);
        return {
          ...quote,
          provider: provider.name,
        } as AggregatedQuote;
      })
    );

    const successfulQuotes = quotes
      .filter(
        (result): result is PromiseFulfilledResult<AggregatedQuote> =>
          result.status === 'fulfilled'
      )
      .map(result => result.value);

    // 按输出金额降序排序
    return successfulQuotes.sort(
      (a, b) => parseFloat(b.outAmount) - parseFloat(a.outAmount)
    );
  }

  async getSwapData(
    chainId: number,
    request: SwapRequest,
    providerName?: string
  ): Promise<SwapResponse> {
    const provider = providerName
      ? this.providerRegistry.getProvider(providerName)
      : this.providerRegistry.getProvidersForChain(chainId)[0];

    if (!provider) {
      throw new Error(`No provider available for chain ${chainId}`);
    }

    return provider.getSwapData(chainId, request);
  }

  getAvailableProviders(): Array<{
    name: string;
    version: string;
    supportedChains: number[];
  }> {
    return this.providerRegistry.getEnabledProviders().map(provider => ({
      name: provider.name,
      version: provider.version,
      supportedChains: provider.supportedChains,
    }));
  }
}
