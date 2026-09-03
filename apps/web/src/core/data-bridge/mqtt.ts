import mqtt, { type MqttClient } from 'mqtt';

/**
 * MQTT 封装：单例连接、topic 订阅、自动重连。
 * 生产按项目配置 broker 地址与凭据。
 */
class MqttBridge {
  private client: MqttClient | null = null;
  private listeners = new Map<string, Set<(payload: unknown) => void>>();

  connect(url = 'ws://localhost:8083/mqtt'): MqttClient {
    if (this.client?.connected) return this.client;
    this.client = mqtt.connect(url, { reconnectPeriod: 3000 });
    return this.client;
  }

  subscribe(topic: string, handler: (payload: unknown) => void): () => void {
    this.connect();
    const set = this.listeners.get(topic) ?? new Set();
    set.add(handler);
    this.listeners.set(topic, set);
    this.client!.subscribe(topic, { qos: 0 });
    this.client!.on('message', (t, buf) => {
      for (const [key, handlers] of this.listeners) {
        if (topicMatch(key, t)) {
          const parsed = safeParse(buf.toString());
          handlers.forEach((h) => h(parsed));
        }
      }
    });
    return () => {
      set.delete(handler);
      if (set.size === 0) this.listeners.delete(topic);
    };
  }
}

function topicMatch(pattern: string, topic: string): boolean {
  // 简易通配：生产用 mqtt-pattern
  const p = pattern.split('/');
  const t = topic.split('/');
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '#') return true;
    if (p[i] === '+') continue;
    if (p[i] !== t[i]) return false;
  }
  return p.length === t.length;
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

export const mqttBridge = new MqttBridge();
