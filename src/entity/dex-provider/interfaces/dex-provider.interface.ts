export interface TokenInfo {
  id: number;
  code?: string;
  name: string;
  address: string;
  decimals: number;
  icon?: string;
  chainId?: number;
  usd?: string;
  provider: string;
}

export type SwapTokenInfo = Pick<
  TokenInfo,
  'code' | 'name' | 'address' | 'usd' | 'decimals'
> & { volume: number };

export interface QuoteRequest {
  inTokenAddress: string;
  outTokenAddress: string;
  amountDecimals: string;
  gasPriceDecimals?: string;
  slippage?: string;
}

export interface QuoteResponse {
  inToken: SwapTokenInfo;
  outToken: SwapTokenInfo;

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
}

export interface SwapRequest extends QuoteRequest {
  account: string;
}

export interface SwapResponse {
  inToken: SwapTokenInfo;
  outToken: SwapTokenInfo;
  estimatedGas: string;
  inAmount: string;
  outAmount: string;
  minOutAmount: string;
  from: string;
  to: string;
  value: string;
  gasPrice: string;
  data: string;
  chainId: number;
  rfqDeadline: number;
  gmxFee: number;
  price_impact: string;
}

export interface GasPriceInfo {
  low?: number;
  standard: number;
  fast: number;
  instant: number;
}

export interface IDexProvider {
  readonly name: string;
  readonly version: string;
  readonly supportedChains: number[];

  getTokenList(chainId: number): Promise<TokenInfo[]>;

  getGasPrice(chainId: number): Promise<GasPriceInfo>;

  getQuote(chainId: number, request: QuoteRequest): Promise<QuoteResponse>;

  getSwapData(chainId: number, request: SwapRequest): Promise<SwapResponse>;

  isChainSupported(chainId: number): boolean;
}
