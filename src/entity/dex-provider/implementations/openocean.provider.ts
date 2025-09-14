import { HttpService } from '@midwayjs/axios';
import { Inject, Provide } from '@midwayjs/decorator';
import * as _ from 'lodash';

import {
  GasPriceInfo,
  QuoteRequest,
  QuoteResponse,
  SwapRequest,
  SwapResponse,
  SwapTokenInfo,
  TokenInfo,
} from '../interfaces/dex-provider.interface';

import { BaseDexProvider } from './base.provider';

interface EthGasPriceInfo {
  legacyGasPrice: number;
  maxPriorityFeePerGas: number;
  maxFeePerGas: number;
  waitTimeEstimate: number;
}

interface EthGasPriceResponse {
  base: number;
  standard: EthGasPriceInfo;
  fast: EthGasPriceInfo;
  instant: EthGasPriceInfo;
  low: EthGasPriceInfo;
  withoutDecimal: {
    base: number;
    standard: EthGasPriceInfo;
    fast: EthGasPriceInfo;
    instant: EthGasPriceInfo;
    low: EthGasPriceInfo;
  };
}

interface OtherEthGasPriceResponse {
  standard: number;
  fast: number;
  instant: number;
  withoutDecimal: {
    standard: string;
    fast: string;
    instant: string;
  };
}

@Provide()
export class OpenOceanProvider extends BaseDexProvider {
  @Inject()
  httpService: HttpService;
  readonly name = 'OpenOcean';
  readonly version = '1.0.0';
  readonly supportedChains = [1, 56, 137, 43114, 42161, 10]; // ETH、BSC、Polygon、Avalanche、Arbitrum、Optimism

  private readonly baseURL = 'https://open-api.openocean.finance';

  private async makeRequest<T>(endpoint: string): Promise<T> {
    const url = `${this.baseURL}${endpoint}`;

    console.log(url);
    const response = await this.httpService.get(url, {
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.data) {
      throw new Error('OpenOcean API error: No data received');
    }

    const data = response.data;

    if (data.code !== 200) {
      console.error('OpenOcean API error: ', data);
      throw new Error(`OpenOcean API error: ${data.error || 'Unknown error'}`);
    }

    return data.data;
  }
  async getTokenList(chainId: number): Promise<TokenInfo[]> {
    this.validateChainSupport(chainId);

    // const chain = this.getChainSymbol(chainId);
    const endpoint = `/v4/${chainId}/tokenList`;

    return await this.makeRequest<Array<TokenInfo>>(endpoint);
  }

  async getGasPrice(chainId: number): Promise<GasPriceInfo> {
    this.validateChainSupport(chainId);

    const endpoint = `/v4/${chainId}/gasPrice`;

    const data = await this.makeRequest<
      EthGasPriceResponse | OtherEthGasPriceResponse
    >(endpoint);

    if (chainId === 1) {
      // Ethereum 主网使用 EthGasPriceResponse 格式
      const ethData = data as EthGasPriceResponse;
      return {
        low: ethData.low.legacyGasPrice,
        standard: ethData.standard.legacyGasPrice,
        fast: ethData.fast.legacyGasPrice,
        instant: ethData.instant.legacyGasPrice,
      };
    } else {
      // 其他链使用 OtherEthGasPriceResponse 格式
      const otherData = data as OtherEthGasPriceResponse;
      return {
        standard: otherData.standard,
        fast: otherData.fast,
        instant: otherData.instant,
      };
    }
  }

  async getQuote(
    chainId: number,
    request: QuoteRequest
  ): Promise<QuoteResponse> {
    this.validateChainSupport(chainId);
    this.validateQuoteRequest(request);

    const pickParams = _.pickBy(
      _.pick(
        request,
        'inTokenAddress',
        'outTokenAddress',
        'amountDecimals',
        'gasPriceDecimals',
        'slippage'
      ),
      value => value !== undefined && value !== null
    );
    const params = new URLSearchParams(pickParams);

    const endpoint = `/v4/${chainId}/quote?${params}`;

    const response = await this.makeRequest<{
      inToken: {
        address: string;
        symbol: string;
        name: string;
        decimals: number;
        usd: string;
        volume: number;
      };
      outToken: {
        address: string;
        symbol: string;
        name: string;
        decimals: number;
        usd: string;
        volume: number;
      };
      inAmount: string;
      outAmount: string;
      estimatedGas: string;
      desxes: Array<{
        dexIndex: number;
        dexCode: string;
        swapAccount: string;
      }>;
      path: {
        from: string;
        to: string;
        parts: number;
        routes: Array<any>;
      };
      save: number;
      price_impact: string;
      exchange: string;
    }>(endpoint);

    const inToken: SwapTokenInfo = {
      code: response.inToken.symbol,
      name: response.inToken.name,
      address: response.inToken.address,
      decimals: response.inToken.decimals,
      usd: response.inToken.usd,
      volume: response.inToken.volume,
    };
    const outToken: SwapTokenInfo = {
      code: response.outToken.symbol,
      name: response.outToken.name,
      address: response.outToken.address,
      decimals: response.outToken.decimals,
      usd: response.outToken.usd,
      volume: response.outToken.volume,
    };
    return {
      inToken,
      outToken,
      inAmount: response.inAmount,
      outAmount: response.outAmount,
      estimatedGas: response.estimatedGas,
      desxes: response.desxes,
      path: response.path,
      save: response.save,
      price_impact: response.price_impact,
      exchange: response.exchange,
    };
  }

  async getSwapData(
    chainId: number,
    request: SwapRequest
  ): Promise<SwapResponse> {
    this.validateChainSupport(chainId);
    this.validateSwapRequest(request);

    const pickParams = _.pickBy(
      _.pick(
        request,
        'inTokenAddress',
        'outTokenAddress',
        'amountDecimals',
        'gasPriceDecimals',
        'slippage',
        'account'
      ),
      value => value !== undefined && value !== null
    );
    const params = new URLSearchParams(pickParams);
    const endpoint = `/v4/${chainId}/swap?${params}`;

    return this.makeRequest<SwapResponse>(endpoint);
  }
}
