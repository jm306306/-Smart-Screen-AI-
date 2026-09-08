import { Module } from '@nestjs/common';
import { MockAuthController, MockGatewayController } from './mock-auth.controller';

/** Mock 统一登录/网关鉴权（本地演示闭环，可被真实网关替换） */
@Module({
  controllers: [MockAuthController, MockGatewayController],
})
export class AuthModule {}
