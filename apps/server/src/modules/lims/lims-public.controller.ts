import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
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

  @Post('delivery/:no/pdf')
  async download(@Param('no') no:string,@Body() body:any,@Res() res:any) {
    const {file}=await this.lims.officialPdf('','客户领取',{no,token:body?.token});
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Disposition','attachment; filename="'+no+'.pdf"');
    res.type('application/pdf').send(file);
  }

  @Post('delivery/:no/receipt')
  receipt(@Param('no') no:string,@Body() body:any) {
    return this.lims.receiveReport(no,body);
  }

  /**
   * 委托合同客户签署（免登录）
   *
   * 客户不是系统用户，给他开账号等于把签署做成摆设。所以用"一次性长令牌 + 短有效期"做凭证：
   * 令牌只出现在业务员发出去的链接里，签完/作废/重发都会失效。
   * 只暴露合同要素（金额、样品、项目、条款），不暴露内部备注和其他客户数据。
   */
  @Get('sign/:token')
  signView(@Param('token') token: string) {
    return this.lims.publicSignView(token);
  }

  /** 客户手写签名提交：姓名/职务/手机号/手写图/同意条款，服务端记 IP 与 UA 作为证据 */
  @Post('sign/:token')
  signSubmit(@Param('token') token: string, @Body() body: any, @Req() req: any) {
    const ip = String(req?.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim() || req?.ip || '';
    return this.lims.signByClientToken(token, body ?? {}, { ip, ua: String(req?.headers?.['user-agent'] ?? '').slice(0, 300) });
  }
}
