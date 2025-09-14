import { Controller, Get, Inject, Query } from '@midwayjs/core';
import _ from 'lodash';

import { ChainQueryDTO } from './chain.dto';
import { ChainService } from './chain.service';

@Controller('/chain')
export class ChainController {
  @Inject()
  chainService: ChainService;

  @Get('/')
  async findChains(@Query() query: ChainQueryDTO) {
    const queryInfo = _.pick(query, ['symbol', 'provider']);
    const page = _.pick(query, ['limit', 'cursor']);
    return this.chainService.findChains(queryInfo, page);
  }
}
