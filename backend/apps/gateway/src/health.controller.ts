import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  @ApiOperation({ summary: '게이트웨이 상태 확인' })
  @Get()
  check() {
    return { status: 'ok', service: 'gateway' };
  }
}
