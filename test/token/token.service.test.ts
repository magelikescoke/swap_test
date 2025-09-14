import { Application, Framework } from '@midwayjs/koa';
import { close, createApp } from '@midwayjs/mock';
import { faker } from '@faker-js/faker';

import { TokenService } from '../../src/entity/token/token.service';
import { DexService } from '../../src/entity/dex-provider/dex.service';
import { RedisLockService } from '../../src/utils/redis-lock.service';
import { SwapTransactionService } from '../../src/entity/swap-transaction/swap-transaction.service';
import { TransactionStatus } from '../../src/entity/swap-transaction/swap-transaction.entity';

describe('TokenService', () => {
  let app: Application;
  let tokenService: TokenService;
  let dexService: DexService;
  let redisLockService: RedisLockService;
  let swapTransactionService: SwapTransactionService;

  beforeAll(async () => {
    app = await createApp<Framework>();
    const ctx = app.getApplicationContext();

    tokenService = await ctx.getAsync<TokenService>(TokenService);
    dexService = await ctx.getAsync<DexService>(DexService);
    redisLockService = await ctx.getAsync<RedisLockService>(RedisLockService);
    swapTransactionService = await ctx.getAsync<SwapTransactionService>(SwapTransactionService);
  });

  afterAll(async () => {
    await tokenService.tokenModel.deleteMany();
    await close(app);
  });

  describe('getTokenList', () => {
    it('should fetch token list successfully', async () => {
      const mockTokens = [
        {
          id: 1,
          code: 'ETH',
          name: 'Ethereum',
          address: faker.finance.ethereumAddress(),
          decimals: 18,
          chainId: 1,
          provider: 'uniswap',
          icon: faker.image.url(),
          usd: faker.finance.amount(),
        },
        {
          id: 2,
          code: 'USDT',
          name: 'Tether',
          address: faker.finance.ethereumAddress(),
          decimals: 6,
          chainId: 1,
          provider: 'uniswap',
          icon: faker.image.url(),
          usd: faker.finance.amount(),
        },
      ];

      jest.spyOn(dexService, 'getAvailableProviders').mockReturnValue([
        {
          name: 'uniswap',
          version: '1.0.0',
          supportedChains: [1, 56],
        },
      ] as any);

      jest.spyOn(dexService, 'getTokenList').mockResolvedValue(mockTokens);
      jest.spyOn(redisLockService, 'executeWithLock').mockImplementation(
        async (_lockKey, callback) => {
          const data = await callback();
          return { success: true, data, fromCache: false };
        }
      );

      const result = await tokenService.getTokenList({ chainId: 1 });

      expect(result).toBeDefined();
      expect(result.tokens).toBeInstanceOf(Array);
      expect(result.chainId).toBe(1);
      expect(dexService.getTokenList).toHaveBeenCalledWith(1, 'uniswap');
    });

    it('should handle pagination with cursor', async () => {
      const mockTokens = Array.from({ length: 50 }, (_, i) => ({
        id: i + 1,
        code: `TOKEN${i}`,
        name: `Token ${i}`,
        address: faker.finance.ethereumAddress(),
        decimals: 18,
        chainId: 1,
        provider: 'uniswap',
        icon: faker.image.url(),
        usd: faker.finance.amount(),
      }));

      jest.spyOn(dexService, 'getAvailableProviders').mockReturnValue([
        {
          name: 'uniswap',
          version: '1.0.0',
          supportedChains: [1],
        },
      ] as any);

      jest.spyOn(dexService, 'getTokenList').mockResolvedValue(mockTokens);
      jest.spyOn(redisLockService, 'executeWithLock').mockImplementation(
        async (_lockKey, callback) => {
          const data = await callback();
          return { success: true, data, fromCache: false };
        }
      );

      const result = await tokenService.getTokenList({
        chainId: 1,
        limit: 10,
        cursor: undefined
      });

      expect(result.tokens).toHaveLength(10);
      expect(result.cursor).toBeDefined();
    });
  });

  describe('getQuote', () => {
    it('should get quotes successfully', async () => {
      const mockQuoteDto = {
        chainId: 1,
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1',
        slippage: '0.5',
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      // Mock getTokenAddressByCode
      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      const mockQuotes = [
        {
          providerName: 'uniswap',
          inAmount: '1000000000000000000',
          outAmount: '3000000000',
          minOutAmount: '2970000000',
          estimatedGas: '150000',
          gasPriceGwei: '20',
          priceImpact: '0.01',
          route: [
            {
              pool: 'ETH/USDT',
              tokenIn: 'ETH',
              tokenOut: 'USDT',
              fee: '3000',
            },
          ],
        },
      ];

      jest.spyOn(dexService, 'getAllQuotes').mockResolvedValue(mockQuotes as any);
      jest.spyOn(redisLockService, 'executeWithLock').mockImplementation(
        async (_lockKey, callback) => {
          const data = await callback();
          return { success: true, data, fromCache: false };
        }
      );

      const result = await tokenService.getQuote(mockQuoteDto);

      expect(result).toBeDefined();
      expect(result.quotes).toBeInstanceOf(Array);
      expect(result.quotes).toHaveLength(1);
      expect(dexService.getAllQuotes).toHaveBeenCalledWith(1, {
        inTokenAddress: mockInTokenAddress,
        outTokenAddress: mockOutTokenAddress,
        amountDecimals: '1',
        slippage: '0.5',
      });
    });

    it('should handle multiple quotes and sort by output amount', async () => {
      const mockQuoteDto = {
        chainId: 1,
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1',
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      const mockQuotes = [
        {
          providerName: 'uniswap',
          inAmount: '1000000000000000000',
          outAmount: '3000000000',
          minOutAmount: '2970000000',
          estimatedGas: '150000',
          gasPriceGwei: '20',
          priceImpact: '0.01',
        },
        {
          providerName: 'sushiswap',
          inAmount: '1000000000000000000',
          outAmount: '3050000000', // Higher output
          minOutAmount: '3019500000',
          estimatedGas: '140000',
          gasPriceGwei: '20',
          priceImpact: '0.008',
        },
      ];

      jest.spyOn(dexService, 'getAllQuotes').mockResolvedValue(mockQuotes as any);
      jest.spyOn(redisLockService, 'executeWithLock').mockImplementation(
        async (_lockKey, callback) => {
          const data = await callback();
          return { success: true, data, fromCache: false };
        }
      );

      const result = await tokenService.getQuote(mockQuoteDto);

      expect(result.quotes).toHaveLength(2);
      // Verify quotes are sorted by output amount (descending)
      expect(parseFloat(result.quotes[0].outAmount)).toBeGreaterThanOrEqual(
        parseFloat(result.quotes[1].outAmount)
      );
    });

    it('should apply pagination to quotes', async () => {
      const mockQuoteDto = {
        chainId: 1,
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1',
        limit: 5,
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      // Create 10 mock quotes
      const mockQuotes = Array.from({ length: 10 }, (_, i) => ({
        providerName: `provider${i}`,
        inAmount: '1000000000000000000',
        outAmount: `${3000000000 - i * 10000000}`, // Decreasing amounts
        minOutAmount: `${2970000000 - i * 10000000}`,
        estimatedGas: '150000',
        gasPriceGwei: '20',
        priceImpact: '0.01',
      }));

      jest.spyOn(dexService, 'getAllQuotes').mockResolvedValue(mockQuotes as any);
      jest.spyOn(redisLockService, 'executeWithLock').mockImplementation(
        async (_lockKey, callback) => {
          const data = await callback();
          return { success: true, data, fromCache: false };
        }
      );

      const result = await tokenService.getQuote(mockQuoteDto);

      expect(result.quotes).toHaveLength(5);
      expect(result.cursor).toBeDefined(); // Should have cursor for next page
    });

    it('should handle error when token not found', async () => {
      const mockQuoteDto = {
        chainId: 1,
        inTokenCode: 'UNKNOWN',
        outTokenCode: 'USDT',
        amountDecimals: '1',
      };

      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockRejectedValue(new Error('Token UNKNOWN not found for chain 1'));

      await expect(tokenService.getQuote(mockQuoteDto)).rejects.toThrow(
        'Token UNKNOWN not found for chain 1'
      );
    });
  });

  describe('executeSwap', () => {
    it('should execute swap successfully with transaction storage and balance check', async () => {
      const mockSwapDto = {
        chainId: 1,
        provider: 'uniswap',
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1',
        slippage: '0.5',
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      // Mock transaction creation and updates
      const mockTransaction = {
        _id: 'tx_123456',
        status: TransactionStatus.PENDING,
        balanceChecked: false,
      } as any;

      jest.spyOn(swapTransactionService, 'createTransaction').mockResolvedValue(mockTransaction);
      jest.spyOn(swapTransactionService, 'updateTransaction').mockResolvedValue({
        ...mockTransaction,
        balanceChecked: true,
        status: TransactionStatus.COMPLETED,
        amountOut: '3000000000',
        estimatedGas: '150000',
      } as any);
      jest.spyOn(swapTransactionService, 'updateTransactionStatus').mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.COMPLETED,
      } as any);

      // Mock getTokenAddressByCode
      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      // Mock getGasPrice
      jest.spyOn(dexService, 'getGasPrice').mockResolvedValue({
        standard: 20000000000, // 20 gwei
        fast: 25000000000,
        instant: 30000000000,
      } as any);

      // Mock getUserAccount
      jest.spyOn(tokenService as any, 'getUserAccount').mockResolvedValue(
        '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3'
      );

      // Mock checkMockBalance - successful balance check
      jest.spyOn(tokenService as any, 'checkMockBalance').mockResolvedValue({
        success: true,
        message: 'Sufficient balance',
        balance: '2000000000000000000',
      });

      // Mock getSwapData
      const mockSwapResponse = {
        inToken: {
          address: mockInTokenAddress,
          symbol: 'ETH',
          decimals: 18,
        },
        outToken: {
          address: mockOutTokenAddress,
          symbol: 'USDT',
          decimals: 6,
        },
        estimatedGas: '150000',
        inAmount: '1000000000000000000',
        outAmount: '3000000000',
        minOutAmount: '2970000000',
        from: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3',
        to: '0x1234567890123456789012345678901234567890',
        value: '0',
        gasPrice: '20000000000',
        data: '0xabcdef',
        chainId: 1,
        rfqDeadline: 0,
        gmxFee: 0,
        price_impact: '0.01',
      };

      jest.spyOn(dexService, 'getSwapData').mockResolvedValue(mockSwapResponse as any);

      const result = await tokenService.executeSwap(mockSwapDto);

      // Verify transaction service was called correctly
      expect(swapTransactionService.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          chainId: 1,
          provider: 'uniswap',
          inTokenCode: 'ETH',
          outTokenCode: 'USDT',
          amountIn: '1',
          slippage: 0.5,
        })
      );
      expect(swapTransactionService.updateTransaction).toHaveBeenCalled();

      // Verify balance check was called
      expect((tokenService as any).checkMockBalance).toHaveBeenCalledWith(
        '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3',
        mockInTokenAddress,
        '1'
      );

      expect(result).toBeDefined();
      expect(result.data).toBeDefined();
      expect(result.from).toBe('0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3');
      expect(dexService.getGasPrice).toHaveBeenCalledWith(1, 'uniswap');
      expect(dexService.getSwapData).toHaveBeenCalledWith(
        1,
        {
          inTokenAddress: mockInTokenAddress,
          outTokenAddress: mockOutTokenAddress,
          amountDecimals: '1',
          gasPriceDecimals: '20000000000',
          slippage: '0.5',
          account: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3',
        },
        'uniswap'
      );
    });

    it('should fail swap when balance check fails', async () => {
      const mockSwapDto = {
        chainId: 1,
        provider: 'uniswap',
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1000',
        slippage: '0.5',
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      // Mock transaction creation
      const mockTransaction = {
        _id: 'tx_failed_123',
        status: TransactionStatus.PENDING,
        balanceChecked: false,
      } as any;

      jest.spyOn(swapTransactionService, 'createTransaction').mockResolvedValue(mockTransaction);
      jest.spyOn(swapTransactionService, 'updateTransaction').mockResolvedValue({
        ...mockTransaction,
        balanceChecked: true,
      } as any);
      jest.spyOn(swapTransactionService, 'updateTransactionStatus').mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.FAILED,
        errorMessage: 'Insufficient balance. Required: 1000, Available: 500',
      } as any);

      // Mock getTokenAddressByCode
      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      // Mock getGasPrice
      jest.spyOn(dexService, 'getGasPrice').mockResolvedValue({
        standard: 20000000000,
        fast: 25000000000,
        instant: 30000000000,
      } as any);

      // Mock getUserAccount
      jest.spyOn(tokenService as any, 'getUserAccount').mockResolvedValue(
        '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3'
      );

      // Mock checkMockBalance - failed balance check
      jest.spyOn(tokenService as any, 'checkMockBalance').mockResolvedValue({
        success: false,
        message: 'Insufficient balance. Required: 1000, Available: 500',
        balance: '500',
      });

      await expect(tokenService.executeSwap(mockSwapDto)).rejects.toThrow(
        'Balance check failed: Insufficient balance. Required: 1000, Available: 500'
      );

      // Verify transaction service was called to update status
      expect(swapTransactionService.updateTransactionStatus).toHaveBeenCalledWith(
        'tx_failed_123',
        TransactionStatus.FAILED,
        'Insufficient balance. Required: 1000, Available: 500'
      );
    });

    it('should handle swap execution failure and update transaction', async () => {
      const mockSwapDto = {
        chainId: 1,
        provider: 'uniswap',
        inTokenCode: 'ETH',
        outTokenCode: 'USDT',
        amountDecimals: '1',
        slippage: '0.5',
      };

      const mockInTokenAddress = '0x0000000000000000000000000000000000000000';
      const mockOutTokenAddress = '0xdac17f958d2ee523a2206206994597c13d831ec7';

      // Mock transaction creation and updates
      const mockTransaction = {
        _id: 'tx_error_456',
        status: TransactionStatus.PENDING,
        balanceChecked: false,
      } as any;

      jest.spyOn(swapTransactionService, 'createTransaction').mockResolvedValue(mockTransaction);
      jest.spyOn(swapTransactionService, 'updateTransaction').mockResolvedValue({
        ...mockTransaction,
        balanceChecked: true,
        status: TransactionStatus.PROCESSING,
      } as any);
      jest.spyOn(swapTransactionService, 'updateTransactionStatus').mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.FAILED,
        errorMessage: 'Network error: Cannot connect to DEX',
      } as any);

      // Mock getTokenAddressByCode
      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockResolvedValueOnce(mockInTokenAddress)
        .mockResolvedValueOnce(mockOutTokenAddress);

      // Mock getGasPrice
      jest.spyOn(dexService, 'getGasPrice').mockResolvedValue({
        standard: 20000000000,
        fast: 25000000000,
        instant: 30000000000,
      } as any);

      // Mock getUserAccount
      jest.spyOn(tokenService as any, 'getUserAccount').mockResolvedValue(
        '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3'
      );

      // Mock checkMockBalance - successful balance check
      jest.spyOn(tokenService as any, 'checkMockBalance').mockResolvedValue({
        success: true,
        message: 'Sufficient balance',
        balance: '2000000000000000000',
      });

      // Mock getSwapData to throw error
      jest.spyOn(dexService, 'getSwapData').mockRejectedValue(
        new Error('Network error: Cannot connect to DEX')
      );

      await expect(tokenService.executeSwap(mockSwapDto)).rejects.toThrow(
        'Network error: Cannot connect to DEX'
      );

      // Verify transaction service was called to update status after error
      expect(swapTransactionService.updateTransactionStatus).toHaveBeenCalledWith(
        'tx_error_456',
        TransactionStatus.FAILED,
        'Network error: Cannot connect to DEX'
      );
    });

    it('should handle token not found error', async () => {
      const mockSwapDto = {
        chainId: 1,
        provider: 'uniswap',
        inTokenCode: 'UNKNOWN',
        outTokenCode: 'USDT',
        amountDecimals: '1',
      };

      // Mock getTokenAddressByCode to throw error
      jest.spyOn(tokenService as any, 'getTokenAddressByCode')
        .mockRejectedValue(new Error('Token UNKNOWN not found for chain 1'));

      await expect(tokenService.executeSwap(mockSwapDto)).rejects.toThrow(
        'Token UNKNOWN not found for chain 1'
      );
    });
  });

  describe('Swap Transaction History', () => {
    it('should get swap transaction history', async () => {
      const mockTransactions = [
        {
          _id: 'tx1',
          userId: 'user1',
          chainId: 1,
          provider: 'uniswap',
          inTokenCode: 'ETH',
          outTokenCode: 'USDT',
          amountIn: '1000000000000000000',
          amountOut: '3000000000',
          status: TransactionStatus.COMPLETED,
          createdAt: new Date(),
        },
        {
          _id: 'tx2',
          userId: 'user1',
          chainId: 56,
          provider: 'pancakeswap',
          inTokenCode: 'BNB',
          outTokenCode: 'BUSD',
          amountIn: '500000000000000000',
          amountOut: '150000000000000000000',
          status: TransactionStatus.COMPLETED,
          createdAt: new Date(),
        },
      ];

      jest.spyOn(swapTransactionService, 'getTransactionHistory').mockResolvedValue({
        transactions: mockTransactions as any,
        total: 2,
      });

      const result = await tokenService.getSwapTransactionHistory('user1', 10, 0);

      expect(result.transactions).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(swapTransactionService.getTransactionHistory).toHaveBeenCalledWith('user1', 10, 0);
    });

    it('should get all transactions when no userId provided', async () => {
      const mockTransactions = [
        {
          _id: 'tx1',
          userId: 'user1',
          chainId: 1,
          status: TransactionStatus.COMPLETED,
        },
        {
          _id: 'tx2',
          userId: 'user2',
          chainId: 1,
          status: TransactionStatus.FAILED,
        },
      ];

      jest.spyOn(swapTransactionService, 'getTransactionHistory').mockResolvedValue({
        transactions: mockTransactions as any,
        total: 2,
      });

      const result = await tokenService.getSwapTransactionHistory();

      expect(result.transactions).toHaveLength(2);
      expect(swapTransactionService.getTransactionHistory).toHaveBeenCalledWith(undefined, 20, 0);
    });

    it('should get transaction by id', async () => {
      const mockTransaction = {
        _id: 'tx123',
        userId: 'user1',
        chainId: 1,
        provider: 'uniswap',
        status: TransactionStatus.COMPLETED,
      };

      jest.spyOn(swapTransactionService, 'getTransactionById').mockResolvedValue(mockTransaction as any);

      const result = await tokenService.getSwapTransactionById('tx123');

      expect(result).toEqual(mockTransaction);
      expect(swapTransactionService.getTransactionById).toHaveBeenCalledWith('tx123');
    });
  });

  describe('getTokenAddressByCode', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      jest.restoreAllMocks();
    });

    it('should get token address from cache', async () => {
      const cachedTokens = [
        {
          id: 1,
          code: 'WETH',
          name: 'Wrapped Ether',
          chainAddresses: [
            {
              chainId: 1,
              address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
              decimals: 18,
              provider: 'uniswap',
            },
          ],
        },
      ];

      jest.spyOn(tokenService.redisService, 'get').mockResolvedValue(
        JSON.stringify(cachedTokens)
      );

      const address = await (tokenService as any).getTokenAddressByCode('WETH', 1);
      expect(address).toBe('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2');
    });

    it('should get token address from database when not in cache', async () => {
      jest.spyOn(tokenService.redisService, 'get').mockResolvedValue(null);

      const mockToken = {
        code: 'DAI',
        name: 'Dai Stablecoin',
        chains: [
          {
            chainId: 1,
            address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
            decimals: 18,
            provider: 'uniswap',
          },
        ],
      };

      jest.spyOn(tokenService.tokenModel, 'findOne').mockResolvedValue(mockToken as any);

      const address = await (tokenService as any).getTokenAddressByCode('DAI', 1);
      expect(address).toBe('0x6B175474E89094C44Da98b954EedeAC495271d0F');
      expect(tokenService.tokenModel.findOne).toHaveBeenCalledWith({
        code: 'DAI',
        'chains.chainId': 1,
        deleted: false,
      });
    });

    it('should throw error when token not found', async () => {
      jest.spyOn(tokenService.redisService, 'get').mockResolvedValue(null);
      jest.spyOn(tokenService.tokenModel, 'findOne').mockResolvedValue(null);

      await expect(
        (tokenService as any).getTokenAddressByCode('NOTFOUND', 1)
      ).rejects.toThrow('Token NOTFOUND not found for chain 1');
    });

    it('should handle case-insensitive token codes', async () => {
      const cachedTokens = [
        {
          id: 1,
          code: 'USDC',
          name: 'USD Coin',
          chainAddresses: [
            {
              chainId: 1,
              address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
              decimals: 6,
              provider: 'uniswap',
            },
          ],
        },
      ];

      jest.spyOn(tokenService.redisService, 'get').mockResolvedValue(
        JSON.stringify(cachedTokens)
      );

      const address = await (tokenService as any).getTokenAddressByCode('usdc', 1);
      expect(address).toBe('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48');
    });
  });
});
