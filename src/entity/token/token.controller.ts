import { Body, Controller, Get, Inject, Post, Query } from '@midwayjs/core';
import { Context } from '@midwayjs/koa';

import {
  GetQuoteDto,
  GetTokenListDto,
  QuoteResponseDto,
  SwapExecuteDTO,
} from './token.dto';
import { TokenService } from './token.service';

@Controller('/token')
export class TokenController {
  @Inject()
  ctx: Context;

  @Inject()
  tokenService: TokenService;

  @Get('/')
  async getTokenList(@Query() query: GetTokenListDto) {
    return this.tokenService.getTokenList(query);
  }

  @Get('/quote')
  async getQuote(@Query() query: GetQuoteDto): Promise<QuoteResponseDto> {
    return this.tokenService.getQuote(query);
  }

  @Post('/swap')
  async executeSwap(@Body() dto: SwapExecuteDTO) {
    return this.tokenService.executeSwap(dto);
  }
}
