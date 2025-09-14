import { Rule, RuleType } from '@midwayjs/validate';

import { PaginationDTO } from '../common/common.dto';

export class ChainQueryDTO extends PaginationDTO {
  @Rule(RuleType.string().optional())
  symbol?: string;

  @Rule(RuleType.string().optional())
  provider?: string; // 渠道商名称
}

export class ChainDetailDTO {
  @Rule(RuleType.number().integer().min(1).required())
  chainId: number;
}
