import { Module } from '@nestjs/common';
import { AgentModule } from './modules/agent/agent.module';
import { AssetsModule } from './modules/assets/assets.module';
import { ConfigsModule } from './modules/configs/configs.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { SecurityModule } from './modules/security/security.module';

@Module({
  imports: [AgentModule, AssetsModule, ConfigsModule, ProjectsModule, SecurityModule],
})
export class AppModule {}
