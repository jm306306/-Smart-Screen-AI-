/** 通用列密度：每页左/右各 3 个模块时的补充数据形态，三套模板共用 */
export interface MixItemLike {
  name?: string;
  value?: number;
}

export const MIX_DETAIL_COLUMNS = [
  { prop: 'name', label: '分类' },
  { prop: 'value', label: '数值', width: 82, align: 'right' },
  { prop: 'rate', label: '占比', width: 72, align: 'right' },
];

/** 环图数据 → 构成明细表：补出占比列，避免左侧只有 KPI + 环图时下半列空着 */
export function buildMixDetail(mix: MixItemLike[]): { list: Array<Record<string, unknown>> } {
  const items = mix.map((m) => ({ name: String(m.name ?? ''), value: Number(m.value ?? 0) }));
  const total = items.reduce((sum, m) => sum + m.value, 0);
  return {
    list: items.map((m) => ({
      name: m.name,
      value: m.value,
      rate: total > 0 ? `${((m.value / total) * 100).toFixed(1)}%` : '—',
    })),
  };
}
