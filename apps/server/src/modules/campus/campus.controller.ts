import { Controller, DefaultValuePipe, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { CampusAnalyticsService } from './campus-analytics.service';
import { CampusSecurityService } from './campus-security.service';

/**
 * 智慧校园取数接口
 *
 * 校园模板此前没有任何真实接口，全部走 /api/mock 兜底；这里给它一条与医疗同构的
 * 聚合通道：/api/campus/analytics/<页面>/<区域>，页面=home|nav1..nav4。
 * 未定义的区域直接 404，不返回"随便给点数据"，避免又要靠肉眼判断哪块是假的。
 */
@Controller('campus')
export class CampusController {
  constructor(
    private readonly analytics: CampusAnalyticsService,
    private readonly security: CampusSecurityService,
  ) {}

  @Get('analytics/snapshot')
  snapshot() {
    return { code: 200, data: this.analytics.snapshot() };
  }

  /**
   * 安防事件处置闭环：大屏读、后台（报警中心）写。
   * 后台 ack / dispatch / close 后，这里下一次轮询就是新状态，不需要额外同步。
   */
  @Get('security/events')
  events(@Query('limit', new DefaultValuePipe(12), ParseIntPipe) limit: number) {
    return this.security.list(limit);
  }

  @Get('security/summary')
  securitySummary() {
    return { code: 200, data: this.security.summary() };
  }

  @Get('analytics/:page/:region')
  region(@Param('page') page: string, @Param('region') region: string) {
    const r = this.analytics.region(page, region);
    if (!r) {
      throw new NotFoundException({
        code: 404,
        message: `未定义的大屏取数：${page}/${region}`,
      });
    }
    return r;
  }
}
