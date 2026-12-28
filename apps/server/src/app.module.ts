import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './modules/admin/admin.module';
import { AgentModule } from './modules/agent/agent.module';
import { AssetsModule } from './modules/assets/assets.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { BasemapModule } from './modules/basemap/basemap.module';
import { ConfigsModule } from './modules/configs/configs.module';
import { DataPlatformModule } from './modules/data-platform/data-platform.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ProjectStudioModule } from './modules/studio/project-studio.module';
import { SecurityModule } from './modules/security/security.module';
import { MockModule } from './modules/mock/mock.module';
import { CampusModule } from './modules/campus/campus.module';
import { MedicalModule } from './modules/medical/medical.module';
import { HrModule } from './modules/hr/hr.module';
import { LimsModule } from './modules/lims/lims.module';

@Module({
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
    CampusModule,
    HrModule,
    LimsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
