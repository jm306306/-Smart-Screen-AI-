import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { SecurityService } from './security-scan.service';
import type { ScanRequest } from './security.types';

@Controller('security')
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  /** 发起一次安全扫描（AppSec / 发布前） */
  @Post('scan')
  scan(@Body() body: ScanRequest) {
    return this.security.scan(body);
  }

  /** 查询扫描结果 */
  @Get('scans/:id')
  get(@Param('id') id: string) {
    return this.security.getScan(id);
  }

  /** 项目扫描记录 */
  @Get('scans')
  list(@Query('projectId') projectId?: string) {
    return this.security.listScans(projectId);
  }

  /** 发布前安全门禁检查 */
  @Get('gate/:projectId')
  gate(@Param('projectId') projectId: string) {
    return this.security.gate(projectId);
  }
}
