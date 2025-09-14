import {
  GasPriceInfo,
  IDexProvider,
  QuoteRequest,
  QuoteResponse,
  SwapRequest,
  SwapResponse,
  TokenInfo,
} from '../interfaces/dex-provider.interface';

export abstract class BaseDexProvider implements IDexProvider {
  abstract readonly name: string;
  abstract readonly version: string;
  abstract readonly supportedChains: number[];

  constructor() {}

  isChainSupported(chainId: number): boolean {
    return this.supportedChains.includes(chainId);
  }

  protected validateChainSupport(chainId: number): void {
    if (!this.isChainSupported(chainId)) {
      throw new Error(`Chain ${chainId} is not supported by ${this.name}`);
    }
  }

  protected validateQuoteRequest(request: QuoteRequest): void {
    if (
      !request.inTokenAddress ||
      !request.outTokenAddress ||
      !request.amountDecimals
    ) {
      throw new Error(
        'Invalid quote request: missing required fields (inTokenAddress, outTokenAddress, amountDecimals)'
      );
    }

    if (request.inTokenAddress === request.outTokenAddress) {
      throw new Error('Input and output tokens cannot be the same');
    }

    // 验证 amountDecimals 是有效数字字符串
    const amount = parseFloat(request.amountDecimals);
    if (isNaN(amount) || amount <= 0) {
      throw new Error('amountDecimals must be a valid positive number string');
    }

    // 验证可选的 gasPriceDecimals
    if (request.gasPriceDecimals) {
      const gasPrice = parseFloat(request.gasPriceDecimals);
      if (isNaN(gasPrice) || gasPrice <= 0) {
        throw new Error(
          'gasPriceDecimals must be a valid positive number string'
        );
      }
    }

    // 验证可选的 slippage
    if (request.slippage !== undefined) {
      const slippage = parseFloat(request.slippage);
      if (isNaN(slippage) || slippage < 0 || slippage > 50) {
        throw new Error('slippage must be a number string between 0 and 50');
      }
    }

    // 验证地址格式 (基本的以太坊地址格式)
    const addressRegex = /^0x[a-fA-F0-9]{40}$/;
    if (!addressRegex.test(request.inTokenAddress)) {
      throw new Error('inTokenAddress must be a valid Ethereum address');
    }
    if (!addressRegex.test(request.outTokenAddress)) {
      throw new Error('outTokenAddress must be a valid Ethereum address');
    }
  }

  protected validateSwapRequest(request: SwapRequest): void {
    this.validateQuoteRequest(request);

    if (!request.account) {
      throw new Error('Account address is required for swap');
    }
  }

  abstract getTokenList(chainId: number): Promise<TokenInfo[]>;

  abstract getGasPrice(chainId: number): Promise<GasPriceInfo>;

  abstract getQuote(
    chainId: number,
    request: QuoteRequest
  ): Promise<QuoteResponse>;

  abstract getSwapData(
    chainId: number,
    request: SwapRequest
  ): Promise<SwapResponse>;
}
