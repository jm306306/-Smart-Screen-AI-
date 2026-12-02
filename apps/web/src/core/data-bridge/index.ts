import { reactive, type UnwrapNestedRefs } from 'vue';
import type { DataBinding } from '@ssai/core-schema';
import { http } from './http';
import { mqttBridge } from './mqtt';
import { poll, type PollHandle } from '@/core/poll-scheduler';

export interface DataSource {
  data: UnwrapNestedRefs<{ value: unknown; loading: boolean; error?: string }>;
  subscribe(): void;
  dispose(): void;
}

/** 统一响应包 {code,data} 解包；兼容 mock 的 code:200 */
function unwrap(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && 'code' in raw && 'data' in raw) {
    const code = Number((raw as { code?: unknown }).code);
    if (code === 0 || code === 200) return (raw as { data?: unknown }).data;
  }
  return raw;
}

/**
 * 通用映射：解包 + 列表别名。
 * /api/v1/* 返回 {items,total}，而 AlarmTable 等组件读取 list，这里补一层兼容。
 */
export function defaultMapper(raw: unknown): unknown {
  const data = unwrap(raw);
  if (data && typeof data === 'object' && 'items' in data && !('list' in data)) {
    return { ...(data as Record<string, unknown>), list: (data as { items?: unknown }).items };
  }
  return data;
}

/** 映射器注册表：后端字段 → 组件 props（按契约配置） */
const mappers: Record<string, (raw: unknown) => unknown> = {
  default: defaultMapper,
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
  let poller: PollHandle | undefined;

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
    // 统一交给公共调度器：多面板同 URL 去重、隐藏暂停、失败退避
    if (binding.poll) {
      const key = `${binding.method ?? 'GET'} ${binding.url} ${JSON.stringify(binding.params ?? {})}`;
      poller = poll(load, binding.poll, key);
    }
  } else if (binding.type === 'mqtt') {
    cleanups.push(mqttBridge.subscribe(binding.topic, (payload) => (state.value = map(payload))));
  }

  return {
    data: state,
    subscribe: () => undefined,
    dispose: () => {
      poller?.dispose();
      cleanups.forEach((fn) => fn());
    },
  };
}
