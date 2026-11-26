import { nextTick } from 'vue';

/**
 * 双标题去重：业务组件（PanelHeader / BasePanel 系列、或显式标了 data-self-title 的组件）
 * 自己已经画了标题栏，外层就不再显示统一的 panel-title。
 *
 * 用 DOM 检测而不是配置开关：装配配置里的 title 仍保留（导出、无障碍、搜索结果都要用），
 * 只是视觉上不重复渲染，避免"每个模块两个标题头"。
 */
export function hideDuplicatePanelTitle(moduleId: string): void {
  nextTick(() => {
    const panel = document.querySelector<HTMLElement>(`.panel[data-module="${moduleId}"]`);
    if (!panel) return;
    const body = panel.querySelector<HTMLElement>('.panel-body');
    if (!body) return;
    if (body.querySelector('.panel-header, [data-self-title="true"], [data-self-title]')) {
      panel.classList.add('has-own-title');
    }
  });
}
