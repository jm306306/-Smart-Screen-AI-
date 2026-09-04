import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AgentModule } from './modules/agent/agent.module';
import { AssetsModule } from './modules/assets/assets.module';
import { ConfigsModule } from './modules/configs/configs.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { SecurityModule } from './modules/security/security.module';

@Module({
  imports: [
    // 加载 apps/server/.env（LLM_PROVIDER / DOUBAO_API_KEY / KIMI_API_KEY 等）
    ConfigModule.forRoot({ isGlobal: true }),
    AgentModule,
    AssetsModule,
    ConfigsModule,
    ProjectsModule,
    SecurityModule,
  ],
})
export class AppModule {}
