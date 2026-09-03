import { Module } from '@nestjs/common';
import { SecurityService } from './security-scan.service';
import { SecurityController } from './security-scan.controller';

@Module({
  providers: [SecurityService],
  controllers: [SecurityController],
  exports: [SecurityService],
})
export class SecurityModule {}
