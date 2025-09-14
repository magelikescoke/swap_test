import { Inject, Provide } from '@midwayjs/core';
import { Model } from 'mongoose';

import {
  CreateTransactionDto,
  UpdateTransactionDto,
} from './swap-transaction.dto';
import {
  SwapTransaction,
  SwapTransactionSchemaName,
  TransactionStatus,
} from './swap-transaction.entity';

@Provide()
export class SwapTransactionService {
  @Inject(SwapTransactionSchemaName)
  swapTransactionModel: Model<SwapTransaction>;

  async createTransaction(dto: CreateTransactionDto): Promise<SwapTransaction> {
    const transaction = new this.swapTransactionModel({
      ...dto,
      status: TransactionStatus.PENDING,
      balanceChecked: false,
    });
    return await transaction.save();
  }

  async updateTransaction(
    transactionId: string,
    dto: UpdateTransactionDto
  ): Promise<SwapTransaction | null> {
    return await this.swapTransactionModel
      .findByIdAndUpdate(transactionId, dto, { new: true })
      .exec();
  }

  async updateTransactionStatus(
    transactionId: string,
    status: TransactionStatus,
    errorMessage?: string
  ): Promise<SwapTransaction | null> {
    const updateData: UpdateTransactionDto = { status };
    if (errorMessage) {
      updateData.errorMessage = errorMessage;
    }
    if (status === TransactionStatus.COMPLETED) {
      updateData.completedAt = new Date();
    }
    return await this.updateTransaction(transactionId, updateData);
  }

  async getTransactionHistory(
    userId?: string,
    limit = 20,
    offset = 0
  ): Promise<{ transactions: SwapTransaction[]; total: number }> {
    const query = userId ? { userId } : {};

    const [transactions, total] = await Promise.all([
      this.swapTransactionModel
        .find(query)
        .sort({ createdAt: -1 })
        .limit(limit)
        .skip(offset)
        .exec(),
      this.swapTransactionModel.countDocuments(query),
    ]);

    return { transactions, total };
  }

  async getTransactionById(
    transactionId: string
  ): Promise<SwapTransaction | null> {
    return await this.swapTransactionModel.findById(transactionId).exec();
  }
}
