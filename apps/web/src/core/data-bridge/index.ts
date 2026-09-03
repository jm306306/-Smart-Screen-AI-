import { reactive, type UnwrapNestedRefs } from 'vue';
import type { DataBinding } from '@ssai/core-schema';
import { http } from './http';
import { mqttBridge } from './mqtt';

export interface DataSource {
  data: UnwrapNestedRefs<{ value: unknown; loading: boolean; error?: string }>;
  subscribe(): void;
  dispose(): void;
}

/** 映射器注册表：后端字段 → 组件 props（按契约配置） */
const mappers: Record<string, (raw: unknown) => unknown> = {
  deviceStatusMapper: (raw) => raw, // 示例：原样透传
};

/**
 * 根据绑定配置创建数据源（REST 轮询 / MQTT 订阅）
 */
export function createSource(binding: DataBinding): DataSource {
  const state = reactive<{ value: unknown; loading: boolean; error?: string }>({
    value: null,
    loading: false,
    error: undefined,
  });
  const cleanups: Array<() => void> = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  const map = (raw: unknown) => (binding.mapper ? (mappers[binding.mapper]?.(raw) ?? raw) : raw);

  if (binding.type === 'rest') {
    const load = async () => {
      state.loading = true;
      try {
        const data = await http.request({ method: binding.method, url: binding.url, params: binding.params });
        state.value = map(data);
      } catch (e) {
        state.error = String(e);
      } finally {
        state.loading = false;
      }
    };
    void load();
    if (binding.poll) timer = setInterval(load, binding.poll);
  } else if (binding.type === 'mqtt') {
    cleanups.push(mqttBridge.subscribe(binding.topic, (payload) => (state.value = map(payload))));
  }

  return {
    data: state,
    subscribe: () => undefined,
    dispose: () => {
      if (timer) clearInterval(timer);
      cleanups.forEach((fn) => fn());
    },
  };
}
