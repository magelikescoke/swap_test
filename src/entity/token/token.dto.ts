import { Rule, RuleType } from '@midwayjs/validate';

import { PaginationDTO } from '../common/common.dto';
import { AggregatedQuote } from '../dex-provider/dex.service';

export class GetTokenListDto extends PaginationDTO {
  @Rule(RuleType.number().integer().positive().optional())
  chainId?: number;
}

export class TokenInfoDto {
  id: number;
  code?: string;
  name: string;
  icon?: string;
  chainAddresses: Array<{
    chainId: number;
    address: string;
    decimals: number;
    provider: string;
  }>;
  usd?: string;
}

export class TokenListResponseDto {
  tokens: TokenInfoDto[];
  chainId?: number;
  cursor?: string;
}

export class GetQuoteDto extends PaginationDTO {
  @Rule(RuleType.number().integer().positive().required())
  chainId: number;

  @Rule(RuleType.string().required())
  inTokenCode: string;

  @Rule(RuleType.string().required())
  outTokenCode: string;

  @Rule(RuleType.string().required())
  amountDecimals: string;

  @Rule(RuleType.string().optional())
  slippage?: string;
}

export class QuoteResponseDto {
  quotes: AggregatedQuote[];
  chainId: number;
  cursor?: string;
}

export class SwapExecuteDTO {
  @Rule(RuleType.number().required())
  chainId: number;

  @Rule(RuleType.string().required())
  provider: string;

  @Rule(RuleType.string().required())
  inTokenCode: string;

  @Rule(RuleType.string().required())
  outTokenCode: string;

  @Rule(RuleType.string().required())
  amountDecimals: string;

  @Rule(RuleType.string().optional())
  slippage?: string;
}
