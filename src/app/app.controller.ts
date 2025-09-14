import { Controller, Get, MidwayHttpError } from '@midwayjs/core';

@Controller('/')
export class AppController {
  @Get('/')
  @Get('/health')
  async check() {
    throw new MidwayHttpError('not_found', 404);
    return 'ok';
  }
}
