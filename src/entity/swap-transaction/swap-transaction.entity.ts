import {
  DocumentType,
  getModelForClass,
  modelOptions,
  prop,
} from '@typegoose/typegoose';
import { Document } from 'mongoose';

export enum TransactionStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

@modelOptions({
  schemaOptions: {
    collection: 'swap_transactions',
    timestamps: true,
  },
})
export class SwapTransaction extends Document {
  @prop({ required: true })
  userId: string;

  @prop({ required: true })
  chainId: number;

  @prop({ required: true })
  provider: string;

  @prop({ required: true })
  inTokenCode: string;

  @prop({ required: true })
  inTokenAddress: string;

  @prop({ required: true })
  outTokenCode: string;

  @prop({ required: true })
  outTokenAddress: string;

  @prop({ required: true })
  amountIn: string;

  @prop()
  amountOut?: string;

  @prop({ required: true })
  slippage: number;

  @prop()
  gasPriceDecimals?: string;

  @prop({ required: true })
  userAccount: string;

  @prop({ enum: TransactionStatus, default: TransactionStatus.PENDING })
  status: TransactionStatus;

  @prop()
  txHash?: string;

  @prop()
  errorMessage?: string;

  @prop({ default: false })
  balanceChecked: boolean;

  @prop()
  estimatedGas?: string;

  @prop()
  executedAt?: Date;

  @prop()
  completedAt?: Date;
}

export type SwapTransactionDocument = DocumentType<SwapTransaction>;
export const SwapTransactionSchemaName = 'SwapTransactionModel';

// Create the model
const Model = getModelForClass(SwapTransaction, {
  schemaOptions: {
    collection: 'swap_transactions',
    timestamps: true,
  },
});

// Export the schema for auto-registration
export const SwapTransactionModel = Model.schema;
