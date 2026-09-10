import { Controller, Get, Param } from '@nestjs/common';

/**
 * 通用 mock 业务数据兜底服务。
 * 背景：AI 生成的页面 binding 常指向 /api/mock/<业务路径>（模板默认），或演示环境无真实后端；
 * 没有兜底数据时表格/图表会空白，影响"任何输入都能出完整页面"的体验闭环。
 * 本控制器按路径关键词返回结构一致的示例数据（与项目通用接口风格 { code, data } 对齐），
 * 真实环境接入后由 vite proxy / nginx 反代覆盖，不影响生产。
 */
@Controller('mock')
export class MockDataController {
  @Get('*')
  mock(@Param('0') path: string) {
    const p = path ?? '';
    return { code: 200, data: this.dispatch(p) };
  }

  /** 按路径关键词路由到数据模板（顺序敏感：map 在前，避免 stations 含 stat 误命中统计） */
  private dispatch(p: string) {
    if (/(map|gis|station|场站|设备点位|points|管线|pipeline)/.test(p)) return this.mapData();
    if (/(rank|ranking|排行|top)/.test(p)) return this.rankData();
    if (/(trend|count|total|汇总|趋势|统计)/.test(p)) return this.trendData();
    if (/(summary|overview|概览|卡片|统计卡|指标|stat-card|statistic|指标卡)/.test(p)) return this.statCardData();
    if (/(pie|type|category|占比|分类|分级)/.test(p)) return this.pieData();
    if (/(list|table|record|history|alarm|fault|warn|log|日志|列表|报警|故障|记录)/.test(p)) return this.listData();
    return this.genericData();
  }

  /** 列表类：FreeTable 结构（columns 由前端按组件 options 决定，这里给行数据） */
  private listData() {
    const rows = [
      { id: 1, name: '1#输气站', status: '正常', value: 86, time: '15:12', unit: '站' },
      { id: 2, name: '2#增压泵站', status: '正常', value: 72, time: '14:40', unit: '站' },
      { id: 3, name: '3#干线阀室', status: '异常', value: 45, time: '12:25', unit: '站' },
      { id: 4, name: '4#末站', status: '正常', value: 91, time: '11:08', unit: '站' },
      { id: 5, name: '5#分输站', status: '告警', value: 38, time: '10:52', unit: '站' },
      { id: 6, name: '6#清管站', status: '正常', value: 67, time: '09:31', unit: '站' },
    ];
    return { list: rows, total: rows.length, rows };
  }

  /** 排行类 */
  private rankData() {
    const names = ['1#输气站', '2#增压泵站', '3#干线阀室', '4#末站', '5#分输站', '6#清管站'];
    return {
      list: names.map((name, i) => ({ rank: i + 1, name, value: 100 - i * 13 })),
      rows: names.map((name, i) => ({ rank: i + 1, name, value: 100 - i * 13 })),
    };
  }

  /** 趋势/统计类：折线/柱状 */
  private trendData() {
    const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const values = [12, 18, 9, 24, 15, 21, 14];
    const values2 = [8, 14, 11, 17, 13, 19, 10];
    return {
      xAxis: { data: days },
      series: [
        { name: '事件数', data: values },
        { name: '处理数', data: values2 },
      ],
      total: values.reduce((a, b) => a + b, 0),
      average: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10,
    };
  }

  /** 占比类 */
  private pieData() {
    return {
      series: [
        {
          name: '类型',
          radius: ['40%', '70%'],
          data: [
            { name: '设备告警', value: 11 },
            { name: '生产事件', value: 6 },
            { name: '安防事件', value: 5 },
            { name: '环境监测', value: 4 },
            { name: '其他', value: 2 },
          ],
        },
      ],
    };
  }

  /** 统计卡类：FreeStatCard items */
  private statCardData() {
    return {
      items: [
        { label: '在线设备', value: 128, unit: '台' },
        { label: '今日告警', value: 23, unit: '条' },
        { label: '场站数量', value: 18, unit: '座' },
        { label: '运行率', value: '98.6%' },
      ],
    };
  }

  /** 地图点类：FreeMap 可消费的节点/边 */
  private mapData() {
    return {
      nodes: [
        { id: '1', name: '1#输气站', x: 116.4, y: 39.9, type: 'station' },
        { id: '2', name: '2#增压泵站', x: 116.8, y: 39.7, type: 'station' },
        { id: '3', name: '3#干线阀室', x: 117.1, y: 39.5, type: 'valve' },
        { id: '4', name: '4#末站', x: 117.5, y: 39.3, type: 'station' },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
        { source: '3', target: '4' },
      ],
    };
  }

  private genericData() {
    return {
      items: [
        { label: '指标一', value: 128 },
        { label: '指标二', value: 96 },
        { label: '指标三', value: 72 },
      ],
      list: [
        { id: 1, name: '示例数据一', value: 86, time: '15:12' },
        { id: 2, name: '示例数据二', value: 72, time: '14:40' },
        { id: 3, name: '示例数据三', value: 45, time: '12:25' },
      ],
    };
  }
}
