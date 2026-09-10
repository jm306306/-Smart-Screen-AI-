import { Module } from '@nestjs/common';
import { MockDataController } from './mock-data.controller';

/** 通用 mock 业务数据兜底（本地演示闭环，真实接口由代理覆盖） */
@Module({
  controllers: [MockDataController],
})
export class MockModule {}
