import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { HrService } from './hr.service';

/**
 * 智慧 HR 取数接口
 *
 * 一页一个接口（/api/hr/page/<pageKey>），返回该页所有区域的取数结果（m1..m8），
 * 前端每个模块用 options.dataPath 指到自己那一块。
 *
 * 为什么不做"一区一接口"：一页 8 区就是 8 次轮询，大屏上 6 页同时开就是 48 条长连接；
 * 一页一次能保证同一帧里的数字互相对得上（在册人数、部门合计、占比加起来必须等）。
 * 拿不到的区域返回 404，不返回"随便给点数据"，免得又要靠肉眼判断哪块是假的。
 */
@Controller('hr')
export class HrController {
  constructor(private readonly hr: HrService) {}

  @Get('page/:key')
  page(@Param('key') key: string) {
    const data = this.hr.page(key);
    if (!data) throw new NotFoundException(`HR 页面不存在：${key}（可用 home / org / attendance / recruit / training / risk）`);
    return data;
  }
}
