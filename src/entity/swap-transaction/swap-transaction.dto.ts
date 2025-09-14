import { TransactionStatus } from './swap-transaction.entity';

export interface CreateTransactionDto {
  userId: string;
  chainId: number;
  provider: string;
  inTokenCode: string;
  inTokenAddress: string;
  outTokenCode: string;
  outTokenAddress: string;
  amountIn: string;
  slippage: number;
  gasPriceDecimals: string;
  userAccount: string;
}

export interface UpdateTransactionDto {
  status?: TransactionStatus;
  balanceChecked?: boolean;
  errorMessage?: string;
  executedAt?: Date;
  amountOut?: string;
  estimatedGas?: string;
  completedAt?: Date;
  txHash?: string;
}
