import { Injectable, Logger } from '@nestjs/common';

export interface Project {
  id: string;
  tenantId: string;
  name: string;
  theme: string;
  layout: string;
  status: 'draft' | 'confirmed' | 'published';
}

/** 项目管理（骨架：内存实现） */
@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);
  private readonly store = new Map<string, Project>();

  create(tenantId: string, name: string, theme = 'pipeline-blue'): Project {
    const p: Project = {
      id: `proj-${Date.now()}`,
      tenantId,
      name,
      theme,
      layout: 'screen-main',
      status: 'draft',
    };
    this.store.set(p.id, p);
    this.logger.log(`project created: ${p.name} (${p.id})`);
    return p;
  }

  confirm(id: string): Project | undefined {
    const p = this.store.get(id);
    if (p) p.status = 'confirmed';
    return p;
  }

  publish(id: string): Project | undefined {
    const p = this.store.get(id);
    if (p) p.status = 'published';
    return p;
  }

  list(tenantId: string): Project[] {
    return [...this.store.values()].filter((p) => p.tenantId === tenantId);
  }
}
