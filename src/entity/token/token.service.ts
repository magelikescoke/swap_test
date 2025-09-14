import { Init, Inject, Provide } from '@midwayjs/core';
import { RedisService } from '@midwayjs/redis';
import Bluebird from 'bluebird';
import _ from 'lodash';
import { SoftDeleteModel } from 'mongoose-delete';

import { RedisLockService } from '../../utils/redis-lock.service';
import { AggregatedQuote, DexService } from '../dex-provider/dex.service';
import {
  SwapRequest,
  SwapResponse,
  TokenInfo,
} from '../dex-provider/interfaces/dex-provider.interface';
import {
  SwapTransaction,
  TransactionStatus,
} from '../swap-transaction/swap-transaction.entity';
import { SwapTransactionService } from '../swap-transaction/swap-transaction.service';

import {
  GetQuoteDto,
  GetTokenListDto,
  QuoteResponseDto,
  SwapExecuteDTO,
  TokenInfoDto,
  TokenListResponseDto,
} from './token.dto';
import { Token, TokenSchemaName } from './token.entity';
// import fs from "fs";

@Provide()
export class TokenService {
  @Inject()
  dexService: DexService;

  @Inject()
  redisService: RedisService;

  @Inject()
  redisLockService: RedisLockService;

  @Inject(TokenSchemaName)
  tokenModel: SoftDeleteModel<Token>;

  @Inject()
  swapTransactionService: SwapTransactionService;

  private readonly CACHE_TTL = 25; // 25秒
  private readonly QUOTE_CACHE_TTL = 30; // 报价缓存30秒

  @Init()
  async init() {}

  async getTokenList(query: GetTokenListDto): Promise<TokenListResponseDto> {
    const { chainId, cursor, limit = 20 } = query;
    const cacheKey = 'token_list:all';
    const lockKey = `${cacheKey}:lock`;

    const result = await this.redisLockService.executeWithLock<TokenInfoDto[]>(
      lockKey,
      async () => {
        const allTokens = await this.fetchTokensFromDexAll(chainId);

        // fs.writeFileSync('./tokens.json', JSON.stringify(allTokens, null, 2));
        this.saveTokensToDatabase(allTokens, chainId).catch(error => {
          console.error('Failed to save tokens to database:', error);
        });

        return allTokens;
      },
      { cacheKey, cacheTTL: this.CACHE_TTL }
    );

    if (!result.data) {
      throw new Error('Failed to fetch token list');
    }

    return this.applyPagination(result.data, cursor, limit, chainId);
  }

  private transformTokenInfo(token: TokenInfo): TokenInfoDto {
    return {
      id: token.id,
      code: token.code,
      name: token.name,
      icon: token.icon,
      chainAddresses: [
        {
          chainId: token.chainId!,
          address: token.address,
          decimals: token.decimals,
          provider: token.provider,
        },
      ],
      usd: token.usd,
    };
  }

  private async saveTokensToDatabase(
    tokens: TokenInfoDto[],
    chainId?: number
  ): Promise<void> {
    try {
      // 按代码和名称分组代币
      const tokenMap = new Map<
        string,
        {
          code?: string;
          name: string;
          icon?: string;
          usd?: string;
          chains: Array<{
            chainId: number;
            address: string;
            decimals: number;
            provider: string;
            providerId?: number;
          }>;
        }
      >();

      for (const tokenDto of tokens) {
        // 使用地址作为键，因为代码可能为空
        const key =
          tokenDto.chainAddresses[0]?.address?.toLowerCase() || tokenDto.name;

        if (!tokenMap.has(key)) {
          tokenMap.set(key, {
            code: tokenDto.code?.toUpperCase(),
            name: tokenDto.name,
            icon: tokenDto.icon,
            usd: tokenDto.usd,
            chains: [],
          });
        }

        const token = tokenMap.get(key)!;

        for (const chainAddress of tokenDto.chainAddresses) {
          token.chains.push({
            chainId: chainAddress.chainId,
            address: chainAddress.address.toLowerCase(),
            decimals: chainAddress.decimals,
            provider: chainAddress.provider,
          });
        }
      }

      // 准备批量操作
      const bulkOps = [];

      for (const [, tokenData] of tokenMap) {
        const filter = {
          code: tokenData.code,
          name: tokenData.name,
        };

        const update = {
          $set: {
            icon: tokenData.icon,
            usd: tokenData.usd,
            isActive: true,
            updatedAt: new Date(),
          },
          $setOnInsert: {
            createdAt: new Date(),
          },
          $addToSet: {
            chains: {
              $each: tokenData.chains.map(chain => ({
                ...chain,
                lastUpdated: new Date(),
              })),
            },
          },
        };

        bulkOps.push({
          updateOne: {
            filter,
            update,
            upsert: true,
          },
        });
      }

      if (bulkOps.length > 0) {
        const codes = Array.from(tokenMap.values()).map(t => t.code);

        if (chainId) {
          // 如果指定了chainId，只更新该链的数据
          await this.tokenModel.updateMany(
            { code: { $in: codes } },
            {
              $pull: {
                chains: {
                  chainId,
                  lastUpdated: { $lt: new Date(Date.now() - 30000) },
                },
              },
            }
          );
        } else {
          await this.tokenModel.updateMany(
            { code: { $in: codes } },
            {
              $pull: {
                chains: {
                  lastUpdated: { $lt: new Date(Date.now() - 30000) },
                },
              },
            }
          );
        }

        const result = await this.tokenModel.bulkWrite(bulkOps, {
          ordered: false, // 出错时继续
        });

        console.log(
          `Saved/Updated ${
            result.upsertedCount + result.modifiedCount
          } tokens to database`
        );
      }
    } catch (error) {
      console.error('Error saving tokens to database:', error);
    }
  }

  private async fetchTokensFromDexAll(
    chainId?: number
  ): Promise<TokenInfoDto[]> {
    if (chainId) {
      // 从该链的所有可用 provider 获取
      const providers = this.dexService.getAvailableProviders();
      const allTokens = new Map<string, TokenInfoDto>();

      for (const providerInfo of providers) {
        if (providerInfo.supportedChains.includes(chainId)) {
          try {
            const tokens = await this.dexService.getTokenList(
              chainId,
              providerInfo.name
            );

            for (const token of tokens) {
              // 使用地址作为键，因为代码可能为空
              const key = token.address.toLowerCase();

              if (!allTokens.has(key)) {
                allTokens.set(key, this.transformTokenInfo(token));
              }
            }
          } catch (error) {
            console.warn(
              `Failed to fetch tokens for chain ${chainId} from ${providerInfo.name}:`,
              error
            );
          }
        }
      }

      const results = Array.from(allTokens.values());

      if (_.isEmpty(results)) {
        throw new Error(`Failed to fetch tokens for chain ${chainId}`);
      }

      return results;
    }

    const providers = this.dexService.getAvailableProviders();
    const allTokens = new Map<string, TokenInfoDto>();

    for (const providerInfo of providers) {
      await Bluebird.map(
        providerInfo.supportedChains,
        async supportedChainId => {
          try {
            const chainTokens = await this.dexService.getTokenList(
              supportedChainId,
              providerInfo.name
            );

            for (const token of chainTokens) {
              // 使用地址作为键，code 可能为空
              const key = token.address.toLowerCase();

              if (allTokens.has(key)) {
                const existingToken = allTokens.get(key)!;
                existingToken.chainAddresses.push({
                  chainId: supportedChainId,
                  address: token.address,
                  decimals: token.decimals,
                  provider: providerInfo.name,
                });
              } else {
                allTokens.set(key, {
                  id: token.id,
                  code: token.code,
                  name: token.name,
                  icon: token.icon,
                  chainAddresses: [
                    {
                      chainId: supportedChainId,
                      address: token.address,
                      decimals: token.decimals,
                      provider: providerInfo.name,
                    },
                  ],
                  usd: token.usd,
                });
              }
            }
          } catch (error) {
            console.warn(
              `Failed to fetch tokens for chain ${supportedChainId} from ${providerInfo.name}:`,
              error
            );
          }
        },
        { concurrency: 10 }
      );
    }

    return Array.from(allTokens.values());
  }

  private applyPagination(
    tokens: TokenInfoDto[],
    cursor?: string,
    limit = 100,
    chainId?: number
  ): TokenListResponseDto {
    // 如果提供了chainId则过滤
    let filteredTokens = [...tokens];
    if (chainId) {
      filteredTokens = filteredTokens.filter(token =>
        token.chainAddresses.some(chain => chain.chainId === chainId)
      );
    }

    const sortedTokens = filteredTokens.sort((a, b) => {
      if (!a.code && !b.code) return a.name.localeCompare(b.name);
      if (!a.code) return 1; // 将没有代码的代币放在最后
      if (!b.code) return -1;

      const codeCompare = a.code.localeCompare(b.code);
      if (codeCompare !== 0) return codeCompare;
      return a.name.localeCompare(b.name);
    });

    let startIndex = 0;
    if (cursor) {
      const cursorParts = cursor.split('_');
      if (cursorParts.length === 2) {
        const [cursorCode, cursorName] = cursorParts;
        startIndex = sortedTokens.findIndex(
          t => t.code === cursorCode && t.name === cursorName
        );
        if (startIndex !== -1) {
          startIndex++;
        } else {
          startIndex = 0;
        }
      } else {
        startIndex = parseInt(cursor, 10) || 0;
      }
    }

    const endIndex = startIndex + limit;
    const paginatedTokens = sortedTokens.slice(startIndex, endIndex);

    // 生成下一个游标
    let nextCursor: string | undefined;
    if (paginatedTokens.length > 0) {
      const lastToken = paginatedTokens[paginatedTokens.length - 1];
      nextCursor = lastToken.code
        ? `${lastToken.code}_${lastToken.name}`
        : `_${lastToken.name}`;
    }

    return {
      tokens: paginatedTokens,
      chainId,
      cursor: nextCursor,
    };
  }

  private async getTokenAddressByCode(
    tokenCode: string,
    chainId: number
  ): Promise<string> {
    const cacheKey = 'token_list:all';
    const cachedTokens = await this.redisService.get(cacheKey);

    if (cachedTokens) {
      const tokens: TokenInfoDto[] = JSON.parse(cachedTokens);
      const token = tokens.find(
        t =>
          t.code?.toUpperCase() === tokenCode.toUpperCase() &&
          t.chainAddresses.some(chain => chain.chainId === chainId)
      );

      if (token) {
        const chainInfo = token.chainAddresses.find(
          chain => chain.chainId === chainId
        );
        if (chainInfo) {
          return chainInfo.address;
        }
      }
    }

    // 缓存中没有，从数据库查找
    const tokenDoc = await this.tokenModel.findOne({
      code: tokenCode.toUpperCase(),
      'chains.chainId': chainId,
      deleted: false,
    });

    if (!tokenDoc) {
      throw new Error(`Token ${tokenCode} not found for chain ${chainId}`);
    }

    const chainInfo = tokenDoc.chains.find(
      (chain: any) => chain.chainId === chainId
    );
    if (!chainInfo) {
      throw new Error(`Token ${tokenCode} not found for chain ${chainId}`);
    }

    return chainInfo.address;
  }

  async getQuote(query: GetQuoteDto): Promise<QuoteResponseDto> {
    const {
      chainId,
      inTokenCode,
      outTokenCode,
      amountDecimals,
      slippage,
      cursor,
      limit = 20,
    } = query;

    // 根据 tokenCode 获取 tokenAddress
    const inTokenAddress = await this.getTokenAddressByCode(
      inTokenCode,
      chainId
    );
    const outTokenAddress = await this.getTokenAddressByCode(
      outTokenCode,
      chainId
    );

    const cacheKey = `quote:${chainId}:${inTokenAddress.toLowerCase()}:${outTokenAddress.toLowerCase()}:${amountDecimals}:${
      slippage || ''
    }`;
    const lockKey = `${cacheKey}:lock`;

    const result = await this.redisLockService.executeWithLock<
      AggregatedQuote[]
    >(
      lockKey,
      async () => {
        // 调用 dexService 获取所有渠道商的报价
        // 每个渠道商会使用自己的 gasPrice
        const quotes = await this.dexService.getAllQuotes(chainId, {
          inTokenAddress,
          outTokenAddress,
          amountDecimals,
          slippage,
        });

        const sortedQuotes = quotes.sort((a, b) => {
          const aAmount = parseFloat(a.outAmount);
          const bAmount = parseFloat(b.outAmount);
          return bAmount - aAmount; // 降序
        });

        console.log(
          `Fetched ${
            sortedQuotes.length
          } quotes for ${inTokenAddress} -> ${outTokenAddress}, best price: ${
            sortedQuotes[0]?.outAmount || 'N/A'
          }`
        );

        return sortedQuotes;
      },
      {
        cacheKey,
        cacheTTL: this.QUOTE_CACHE_TTL,
      }
    );

    if (!result.data) {
      throw new Error('Failed to fetch quotes');
    }

    return this.applyQuotePagination(result.data, cursor, limit, chainId);
  }

  private applyQuotePagination(
    quotes: AggregatedQuote[],
    cursor?: string,
    limit = 20,
    chainId?: number
  ): QuoteResponseDto {
    let startIndex = 0;

    if (cursor) {
      startIndex = parseInt(cursor, 10) || 0;
    }

    const endIndex = startIndex + limit;
    const paginatedQuotes = quotes.slice(startIndex, endIndex);

    let nextCursor: string | undefined;
    if (endIndex < quotes.length) {
      nextCursor = endIndex.toString();
    }

    return {
      quotes: paginatedQuotes,
      chainId: chainId!,
      cursor: nextCursor,
    };
  }

  async executeSwap(dto: SwapExecuteDTO): Promise<SwapResponse> {
    const {
      chainId,
      provider,
      inTokenCode,
      outTokenCode,
      amountDecimals,
      slippage,
    } = dto;

    // 根据 tokenCode 获取 tokenAddress
    const inTokenAddress = await this.getTokenAddressByCode(
      inTokenCode,
      chainId
    );
    const outTokenAddress = await this.getTokenAddressByCode(
      outTokenCode,
      chainId
    );

    // 获取 gasPrice
    const gasPriceInfo = await this.dexService.getGasPrice(chainId, provider);
    const gasPriceDecimals = gasPriceInfo.standard.toString();
    console.log(`Fetched gas price for ${provider}: ${gasPriceDecimals}`);

    // 获取用户账户（mock 实现）
    const userAccount = await this.getUserAccount();

    // 创建交易记录
    const transaction = await this.swapTransactionService.createTransaction({
      userId: 'mock_user_' + Math.random().toString(36).substr(2, 9), // 模拟 userId
      chainId,
      provider,
      inTokenCode,
      inTokenAddress,
      outTokenCode,
      outTokenAddress,
      amountIn: amountDecimals,
      slippage: parseFloat(slippage || '0.5'),
      gasPriceDecimals,
      userAccount,
    });
    console.log(`Created swap transaction: ${transaction._id}`);

    // 执行假的余额校验
    const balanceCheckResult = await this.checkMockBalance(
      userAccount,
      inTokenAddress,
      amountDecimals
    );

    // 更新交易记录的余额检查状态
    await this.swapTransactionService.updateTransaction(
      transaction._id!.toString(),
      {
        balanceChecked: true,
      }
    );

    if (!balanceCheckResult.success) {
      await this.swapTransactionService.updateTransactionStatus(
        transaction._id!.toString(),
        TransactionStatus.FAILED,
        balanceCheckResult.message
      );

      throw new Error(`Balance check failed: ${balanceCheckResult.message}`);
    }

    // 更新交易状态为处理中
    await this.swapTransactionService.updateTransaction(
      transaction._id!.toString(),
      {
        status: TransactionStatus.PROCESSING,
        executedAt: new Date(),
      }
    );

    try {
      const request: SwapRequest = {
        inTokenAddress,
        outTokenAddress,
        amountDecimals,
        gasPriceDecimals,
        slippage,
        account: userAccount,
      };

      // 执行swap
      const swapResponse = await this.dexService.getSwapData(
        chainId,
        request,
        provider
      );

      // 更新交易记录为成功
      await this.swapTransactionService.updateTransaction(
        transaction._id!.toString(),
        {
          status: TransactionStatus.COMPLETED,
          amountOut: swapResponse.outAmount || '0',
          estimatedGas: swapResponse.estimatedGas,
          completedAt: new Date(),
        }
      );

      console.log(`Swap transaction ${transaction._id} completed successfully`);

      return swapResponse;
    } catch (error) {
      // 如果swap失败，更新交易记录
      await this.swapTransactionService.updateTransactionStatus(
        transaction._id!.toString(),
        TransactionStatus.FAILED,
        error.message
      );

      console.error(`Swap transaction ${transaction._id} failed:`, error);
      throw error;
    }
  }

  private async getUserAccount(): Promise<string> {
    // Mock 实现：返回一个假的账户地址
    // 在实际实现中，这里应该从用户会话、数据库或钱包中获取
    const mockAccounts = [
      '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb3',
      '0x5aAeb6053f3E94C9b9A09f33669435E7Ef1BeAed',
      '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359',
      '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB',
      '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb',
    ];

    // 随机选择一个 mock 账户
    const randomIndex = Math.floor(Math.random() * mockAccounts.length);
    const selectedAccount = mockAccounts[randomIndex];

    console.log(`Using mock account: ${selectedAccount}`);
    return selectedAccount;
  }

  private async checkMockBalance(
    userAccount: string,
    tokenAddress: string,
    amount: string
  ): Promise<{ success: boolean; message: string; balance?: string }> {
    // 模拟余额校验逻辑
    // 在实际应用中，这里应该调用区块链接口获取真实余额

    console.log(
      `Checking balance for account: ${userAccount}, token: ${tokenAddress}, required: ${amount}`
    );

    // 生成一个随机的模拟余额（在实际金额的 0.5 到 2 倍之间）
    const requiredAmount = parseFloat(amount);
    const randomMultiplier = 0.5 + Math.random() * 1.5; // 0.5 到 2 之间的随机数
    const mockBalance = (requiredAmount * randomMultiplier).toString();

    // 90% 的概率通过余额检查
    const passCheck = Math.random() < 0.9;

    if (passCheck) {
      console.log(
        `Balance check passed. Account balance: ${mockBalance}, required: ${amount}`
      );
      return {
        success: true,
        message: 'Sufficient balance',
        balance: mockBalance,
      };
    } else {
      console.log(
        `Balance check failed. Account balance: ${mockBalance}, required: ${amount}`
      );
      return {
        success: false,
        message: `Insufficient balance. Required: ${amount}, Available: ${mockBalance}`,
        balance: mockBalance,
      };
    }
  }

  async getSwapTransactionHistory(
    userId?: string,
    limit = 20,
    offset = 0
  ): Promise<{ transactions: SwapTransaction[]; total: number }> {
    return await this.swapTransactionService.getTransactionHistory(
      userId,
      limit,
      offset
    );
  }

  async getSwapTransactionById(
    transactionId: string
  ): Promise<SwapTransaction | null> {
    return await this.swapTransactionService.getTransactionById(transactionId);
  }
}
