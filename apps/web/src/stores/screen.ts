import { defineStore } from 'pinia';
import type { ProjectConfig, PageConfig } from '@ssai/core-schema';

/** 大屏全局状态：项目配置 / 当前页 / 主题 / 登录态 */
export const useScreenStore = defineStore('screen', {
  state: () => ({
    project: null as ProjectConfig | null,
    currentPage: null as PageConfig | null,
    themeId: 'pipeline-blue',
    token: '' as string,
    projectName: '' as string,
  }),
  getters: {
    title: (s) => s.currentPage?.title ?? s.projectName ?? '大屏可视化',
  },
  actions: {
    loadProject(project: ProjectConfig) {
      this.project = project;
      this.projectName = project.name;
      if (project.pages.length) this.currentPage = project.pages[0];
    },
    switchPage(pageId: string) {
      this.currentPage = this.project?.pages.find((p) => p.id === pageId) ?? null;
    },
  },
  persist: true,
});
