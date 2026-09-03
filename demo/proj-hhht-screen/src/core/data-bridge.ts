// 数据桥接：REST 轮询 + MQTT 订阅（简化实现，生产可换成 axios + mqtt@5）
import { reactive } from 'vue';
import { authHeader } from './auth-client';

export interface DataSource {
  kind: 'rest' | 'mqtt';
  url?: string;
  topic?: string;
  poll?: number;
  data: { value: unknown };
  destroy: () => void;
}

/** 模拟数据：REST 走 vite proxy（同源）并注入统一登录 Token，MQTT 直连 */
export function createDataSource(binding: { type: 'rest' | 'mqtt'; url?: string; topic?: string; poll?: number }): DataSource {
  const data = reactive({ value: null });
  let timer: ReturnType<typeof setInterval> | undefined;

  if (binding.type === 'rest' && binding.url) {
    const fetchData = () =>
      fetch(binding.url!, { headers: authHeader() })
        .then((r) => r.json())
        .then((d) => (data.value = d))
        .catch(() => {});
    fetchData();
    if (binding.poll) timer = setInterval(fetchData, binding.poll);
  } else if (binding.type === 'mqtt' && binding.topic) {
    // 生产：mqtt.connect(import.meta.env.VITE_MQTT_URL) + subscribe(topic)
    data.value = { topic: binding.topic, note: 'MQTT 待接入（见 mqtt 依赖）' };
  }

  return { kind: binding.type, url: binding.url, topic: binding.topic, poll: binding.poll, data, destroy: () => timer && clearInterval(timer) };
}
