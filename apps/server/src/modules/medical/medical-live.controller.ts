import { Body, Controller, Get, Post } from '@nestjs/common';

/**
 * 互联网医院 · 患者端与大屏的实时联动
 *
 * 患者端每完成一个动作（挂号 / 问诊 / 看报告），POST 一条事件到这里；
 * 大屏与联动演示页轮询 GET /api/medical/live 拿到最新计数与事件流。
 * 内存态即可满足演示：进程重启回到种子值，不落库、不影响其它业务数据。
 */
type EventType = 'register' | 'consult' | 'report' | 'triage' | 'pay' | 'aiRead' | 'critical';

interface MedicalEvent {
  id: number;
  type: EventType;
  text: string;
  patient: string;
  dept: string;
  at: string;
}

const TYPE_LABEL: Record<EventType, string> = {
  register: '预约挂号',
  consult: '在线问诊',
  report: '报告解读',
  triage: '智能导诊',
  pay: '诊间支付',
  aiRead: '检验 AI 解读',
  critical: '危急值处置',
};

interface LiveNotice {
  id: number;
  level: 'critical' | 'info';
  title: string;
  desc: string;
  patient: string;
  at: string;
}

const state = {
  seq: 6,
  counters: {
    outpatient: 8642,
    consult: 2860,
    aiRead: 1204,
    queue: 12,
    register: 4120,
    triage: 986,
  },
  notices: [] as LiveNotice[],
  events: [
    { id: 6, type: 'report' as EventType, text: '血常规解读完成，提示 3 项异常', patient: '李*明', dept: '检验科', at: '15:54' },
    { id: 5, type: 'consult' as EventType, text: '图文问诊接入，医生 3 分钟内接诊', patient: '王**', dept: '心血管内科', at: '15:51' },
    { id: 4, type: 'register' as EventType, text: '预约 12-19 09:30 专家号', patient: '赵**', dept: '神经内科', at: '15:47' },
    { id: 3, type: 'triage' as EventType, text: '智能导诊推荐心血管内科（匹配 92%）', patient: '周**', dept: '心血管内科', at: '15:42' },
    { id: 2, type: 'pay' as EventType, text: '诊间支付完成，自付 20.00 元', patient: '陈**', dept: '门诊收费', at: '15:36' },
    { id: 1, type: 'consult' as EventType, text: '视频问诊结束，开具电子处方 1 张', patient: '刘**', dept: '内分泌科', at: '15:28' },
    { id: 0, type: 'register' as EventType, text: '当日挂号，候诊 23 分钟', patient: '吴**', dept: '呼吸内科', at: '15:19' },
    { id: -1, type: 'report' as EventType, text: '胸部 CT AI 初筛完成：肺结节 6mm', patient: '孙**', dept: '影像科', at: '15:12' },
    { id: -2, type: 'triage' as EventType, text: '智能导诊推荐内分泌科（匹配 86%）', patient: '郑**', dept: '内分泌科', at: '15:04' },
    { id: -3, type: 'consult' as EventType, text: '慢病续方申请，药师审方通过', patient: '钱**', dept: '全科医学', at: '14:58' },
    { id: -4, type: 'pay' as EventType, text: '住院预交金线上续缴 3,000 元', patient: '冯**', dept: '住院处', at: '14:46' },
    { id: -5, type: 'report' as EventType, text: '检验结果异常解读：白细胞 11.2', patient: '何**', dept: '检验科', at: '14:37' },
  ] as MedicalEvent[],
};

function nowHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

@Controller('medical')
export class MedicalLiveController {
  @Get('live')
  live() {
    const c = state.counters;
    return {
      code: 200,
      data: {
        updatedAt: nowHm(),
        counters: [
          { label: '今日门诊', value: c.outpatient.toLocaleString('zh-CN'), unit: '人次' },
          { label: '在线问诊', value: c.consult.toLocaleString('zh-CN'), unit: '单' },
          { label: 'AI 报告解读', value: c.aiRead.toLocaleString('zh-CN'), unit: '份' },
          { label: '待接诊队列', value: String(c.queue), unit: '人' },
        ],
        totals: c,
        events: state.events.slice(0, 9),
      },
    };
  }

  /** 供 FreeStatCard 直接消费：{ items }（大屏首页「运营态势 · 实时」绑定此接口） */
  @Get('live/cards')
  cards() {
    const c = state.counters;
    return {
      code: 200,
      data: {
        items: [
          { label: '今日门诊', value: c.outpatient.toLocaleString('zh-CN'), unit: '人次', decor: 'glow' },
          { label: '在线问诊', value: c.consult.toLocaleString('zh-CN'), unit: '单', decor: 'glow' },
          { label: 'AI 报告解读', value: c.aiRead.toLocaleString('zh-CN'), unit: '份', decor: 'glow' },
        ],
      },
    };
  }

  /** 患者端消息中心：医生处置危急值后回传的提醒 */
  @Get('notices')
  notices() {
    return { code: 200, data: { notices: state.notices.slice(0, 20) } };
  }

  /** 医生端处置危急值 → 生成患者提醒 + 记一条事件，大屏与患者端同时可见 */
  @Post('notify')
  notify(@Body() body: { level?: 'critical' | 'info'; title?: string; desc?: string; patient?: string }) {
    const level = body?.level ?? 'info';
    const patient = body?.patient ?? '匿名患者';
    const title = body?.title ?? '诊疗提醒';
    const at = nowHm();
    state.seq += 1;
    state.notices.unshift({ id: state.seq, level, title, desc: body?.desc ?? '', patient, at });
    state.notices = state.notices.slice(0, 20);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'critical',
      text: title,
      patient,
      dept: '急诊 / 检验科',
      at,
    });
    state.events = state.events.slice(0, 40);
    return { code: 200, data: { notices: state.notices.length } };
  }

  /** 供 FreeTable 类组件直接消费：{ list, rows } */
  @Get('live/queue')
  queue() {
    const rows = state.events.slice(0, 9).map((e) => ({
      time: e.at,
      patient: e.patient,
      dept: e.dept,
      action: TYPE_LABEL[e.type],
      status:
        e.type === 'critical'
          ? '已通报'
          : e.type === 'report' || e.type === 'aiRead'
            ? '已解读'
            : e.type === 'consult'
              ? '接诊中'
              : '已完成',
    }));
    return { code: 200, data: { list: rows, rows } };
  }

  @Post('events')
  push(@Body() body: { type?: EventType; patient?: string; dept?: string; detail?: string }) {
    const type: EventType = body?.type ?? 'consult';
    if (!(type in TYPE_LABEL)) return { code: 400, message: `未知事件类型：${type}` };

    const c = state.counters;
    if (type === 'register') {
      c.outpatient += 1;
      c.register += 1;
      c.queue += 1;
    } else if (type === 'consult') {
      c.consult += 1;
      c.queue += 1;
    } else if (type === 'report') {
      c.aiRead += 1;
    } else if (type === 'triage') {
      c.triage += 1;
    } else if (type === 'aiRead') {
      // 检验报告经 AI 初审后发布，计一次「AI 解读」
      c.aiRead += 1;
    }

    const patient = body?.patient ?? '匿名患者';
    const dept = body?.dept ?? '互联网医院';
    const text = body?.detail ?? `${TYPE_LABEL[type]}已提交`;
    state.seq += 1;
    state.events.unshift({ id: state.seq, type, text, patient, dept, at: nowHm() });
    state.events = state.events.slice(0, 40);

    return { code: 200, data: { type, counters: c } };
  }
}
