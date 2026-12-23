import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { MockAuthController, MockGatewayController } from './mock-auth.controller';

/** 会话与鉴权：真实账号校验 + HMAC 会话 + 全局守卫 */
@Module({
  imports: [AdminModule],
  controllers: [AuthController, MockAuthController, MockGatewayController],
  providers: [AuthService, AuthGuard],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
