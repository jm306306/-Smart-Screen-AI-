import { ClawController } from './claw.controller';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './modules/admin/admin.module';
import { AgentModule } from './modules/agent/agent.module';
import { AssetsModule } from './modules/assets/assets.module';
import { AuthModule } from './modules/auth/auth.module';
import { BasemapModule } from './modules/basemap/basemap.module';
import { ConfigsModule } from './modules/configs/configs.module';
import { DataPlatformModule } from './modules/data-platform/data-platform.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ProjectStudioModule } from './modules/studio/project-studio.module';
import { SecurityModule } from './modules/security/security.module';
import { MockModule } from './modules/mock/mock.module';
import { MedicalModule } from './modules/medical/medical.module';

@Module({
  controllers: [ClawController],
  imports: [
    // 加载 apps/server/.env（LLM_PROVIDER / DOUBAO_API_KEY / KIMI_API_KEY 等）
    ConfigModule.forRoot({ isGlobal: true }),
    AdminModule,
    AgentModule,
    AssetsModule,
    AuthModule,
    BasemapModule,
    ConfigsModule,
    DataPlatformModule,
    ProjectsModule,
    ProjectStudioModule,
    SecurityModule,
    MockModule,
    MedicalModule,
  ],
})
export class AppModule {}
