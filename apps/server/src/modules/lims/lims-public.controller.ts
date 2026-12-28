import { Controller, Get, Param, Query } from '@nestjs/common';
import { LimsService } from './lims.service';

/**
 * 报告验真（对外公开）
 *
 * 这一组接口是给"客户拿到 PDF 后扫码"用的，所以：
 *  - 不需要登录：客户不是系统用户，要求他先开账号等于把验真做成摆设
 *  - 只读、不列检测明细：验真回答"这份是不是你出的、有没有被改、还有效吗"，
 *    不回答"检了什么、结果多少"——结果在报告本体里，公开接口不该成为数据出口
 */
@Controller('public/lims')
export class LimsPublicController {
  constructor(private readonly lims: LimsService) {}

  /** 按报告编号验真；d = 二维码里带的内容摘要（前 16 位），不带也能查，但会提示"未比对内容" */
  @Get('verify/:no')
  verify(@Param('no') no: string, @Query('d') d?: string) {
    return this.lims.verifyReport(no, d);
  }
}
