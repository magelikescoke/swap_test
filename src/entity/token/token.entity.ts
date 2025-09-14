import { randomUUID } from 'crypto';

import { Schema } from 'mongoose';
import MongooseDelete, { SoftDeleteDocument } from 'mongoose-delete';

import normalize from '../../utils/mongoose-plugins/normalize';

interface ChainInfo {
  chainId: number;
  address: string;
  decimals: number;
  provider: string;
  providerId?: number;
  volume?: number;
  lastUpdated: Date;
}

interface Token extends SoftDeleteDocument {
  tokenId: typeof Schema.Types.UUID;
  code: string;
  name: string;
  icon?: string;
  usd?: string;
  chains: ChainInfo[];
  primaryChainId?: number;
  isActive: boolean;
  metadata?: Record<string, any>;
}

const ChainInfoSchema = new Schema<ChainInfo>(
  {
    chainId: {
      type: Number,
      required: true,
    },
    address: {
      type: String,
      required: true,
    },
    decimals: {
      type: Number,
      required: true,
    },
    provider: {
      type: String,
      required: true,
    },
    providerId: {
      type: Number,
      required: false,
    },
    volume: {
      type: Number,
      required: false,
    },
    lastUpdated: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false }
);

const TokenSchema = new Schema<Token>(
  {
    tokenId: {
      type: Schema.Types.UUID,
      required: true,
      unique: true,
      default: () => randomUUID() as unknown as typeof Schema.Types.UUID,
    },
    code: {
      type: String,
      required: true,
      uppercase: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      index: true,
    },
    icon: {
      type: String,
      required: false,
    },
    usd: {
      type: String,
      required: false,
    },
    chains: {
      type: [ChainInfoSchema],
      required: true,
      default: [],
    },
    metadata: {
      type: Schema.Types.Mixed,
      required: false,
    },
  },
  {
    collection: 'Token',
    timestamps: true,
  }
);

TokenSchema.index({ code: 1, name: 1 });
TokenSchema.index({ 'chains.chainId': 1, 'chains.address': 1 });

TokenSchema.plugin(MongooseDelete, { overrideMethods: true, deletedAt: true });
TokenSchema.plugin(normalize, { uuidField: 'tokenId' });

export const TokenSchemaName = 'TokenSchema';

export { Token, TokenSchema };
