<script setup lang="ts">
/**
 * 患者端 · 消息中心
 * 业务语义：互联网医院的每条消息都对应一个"可办动作"，不做纯通知墙。
 * 分类 = 报告 / 处方 / 复诊 / 系统，点进去直接落到对应业务页。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import MobileTabBar from './MobileTabBar.vue';
import type { TabKey } from './MobileTabBar.vue';
import { fetchNotices } from './live';

type Target =
  | 'home'
  | 'notice'
  | 'hospital'
  | 'mine'
  | 'triage'
  | 'consult'
  | 'report'
  | 'register'
  | 'imaging'
  | 'imreport'
  | 'abpm'
  | 'verify'
  | 'rx';
const props = defineProps<{ onOpen: (view: Target) => void; onTab: (key: TabKey) => void }>();

/* 影像报告固定口径，与后端 imaging-report.data.ts 一致 */
const RPT_NO = 'RPT20261218026-01';
const RPT_DIGEST = '2B4A C1BF D3A5 3E43';
const REPORT_PDF = '/api/medical/imaging-report.pdf';
const ABPM_NO = 'RPT20261222007-01';
const ABPM_PDF = '/api/medical/study-report.pdf?no=ABPM20261222007';
/** 动态血压报告会被修订：号码与摘要按服务端现行版本显示，别把 -01 写死在消息里 */
const abpmNo = ref(ABPM_NO);
const abpmDigest = ref('4932 C4C2 5FD5 55CC');
const abpmVersion = ref(1);
const abpmPrevNo = ref('');
const abpmVerifyHref = () =>
  `/?view=verify&no=${encodeURIComponent(abpmNo.value)}&d=${encodeURIComponent(abpmDigest.value.replace(/\s/g, ''))}#/m`;
const pdfName = (to: string) => (to === 'abpm' ? `动态血压报告-${abpmNo.value}.pdf` : REPORT_PDF_NAME);
const REPORT_PDF_NAME = '影像诊断报告-RPT20261218026-01.pdf';
const reportVerifyHref = () =>
  `/?view=verify&no=${RPT_NO}&d=${RPT_DIGEST.replace(/\s/g, '')}#/m`;

type Kind = 'report' | 'rx' | 'follow' | 'sys';
const filters: { key: 'all' | Kind; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'report', label: '报告' },
  { key: 'rx', label: '处方' },
  { key: 'follow', label: '复诊提醒' },
  { key: 'sys', label: '系统' },
];
const filter = ref<'all' | Kind>('all');

const baseMessages: {
  kind: Kind;
  title: string;
  desc: string;
  time: string;
  unread: boolean;
  action: string;
  to: Target | '';
  /** 危急值类提醒：红色图标 + 角标 */
  critical?: boolean;
}[] = [
  {
    kind: 'rx' as Kind,
    title: '电子处方审核通过',
    desc: '氨氯地平片 5mg × 28 片，药师已审核，预计今日 18:00 前配送到家。',
    time: '09:48',
    unread: true,
    action: '查看处方',
    to: 'rx',
  },
  {
    kind: 'follow' as Kind,
    title: '胸部 CT 复查可预约',
    desc: '本次 CT 见右肺上叶 6.2 mm 磨玻璃结节（Lung-RADS 3），需 6 个月后（2027 年 6 月）复查薄层 CT，可先锁定影像科号源。',
    time: '12-19',
    unread: true,
    action: '去预约',
    to: 'register',
  },
  {
    kind: 'report' as Kind,
    title: '检验报告已出具 · 血常规',
    desc: '白细胞 11.2 ↑、中性粒细胞比例 78.4% ↑，AI 已解读 3 项异常。',
    time: '12-18',
    unread: true,
    action: '查看解读',
    to: 'report',
  },
  {
    kind: 'report' as Kind,
    title: '影像诊断报告已签发 · 胸部 CT',
    desc: '张建国主任医师已签发（12-18 11:05）：右肺上叶纯磨玻璃结节 6.2 mm，Lung-RADS 3 类，建议 6 个月后复查。',
    time: '12-18',
    unread: true,
    action: '查看报告',
    to: 'imreport',
  },
  {
    kind: 'follow' as Kind,
    title: '高血压随访提醒',
    desc: '距上次随访 26 天，请在 3 日内上传家庭血压（早晚各一次，连测 7 天）。',
    time: '昨天',
    unread: false,
    action: '去随访',
    to: 'consult',
  },
  {
    kind: 'follow' as Kind,
    title: '复诊续方已可开方',
    desc: '李慧敏医师提示：血压达标可续方 4 周，本次免挂号费。',
    time: '昨天',
    unread: false,
    action: '去续方',
    to: 'consult',
  },
  {
    kind: 'sys' as Kind,
    title: '检查预约成功 · 胸部 CT',
    desc: '12 月 18 日 09:40 影像科 3 号机，请提前 15 分钟到院，需空腹 4 小时。',
    time: '12-17',
    unread: false,
    action: '查看预约',
    to: 'register',
  },
  {
    kind: 'sys' as Kind,
    title: '互联网医院服务时间调整',
    desc: '12 月 20 日 00:00–06:00 系统升级，图文问诊暂停，急诊请拨打 120。',
    time: '12-16',
    unread: false,
    action: '',
    to: '',
  },
];

/** 医生端回传的实时提醒（危急值处置等）沉淀到这里，置顶展示 */
type Msg = (typeof baseMessages)[number];
const live = ref<Msg[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;
const seen = new Set<number>();

/** 医生端回传的标题 → 落地页：影像回影像页，处方/配送回处方页，其余回报告解读 */
const routeOf = (title: string): { kind: Kind; action: string; to: Target } => {
  // 动态血压等签发类报告直接进报告页，影像仍先进阅片页
  if (title.includes('动态血压')) return { kind: 'report', action: '查看报告', to: 'abpm' };
  if (title.includes('影像')) return { kind: 'report', action: '查看影像', to: 'imaging' };
  if (/处方|药品|配送|签收|发货|派送/.test(title)) {
    if (title.includes('签收')) return { kind: 'rx', action: '查看订单', to: 'rx' };
    if (/发货|配送|派送/.test(title)) return { kind: 'rx', action: '查看配送', to: 'rx' };
    return { kind: 'rx', action: '查看处方', to: 'rx' };
  }
  return { kind: 'report', action: '查看解读', to: 'report' };
};

const pull = async () => {
  const notices = await fetchNotices();
  for (const n of notices) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    const r = routeOf(n.title);
    live.value.push({
      kind: r.kind,
      title: n.title,
      desc: n.desc,
      time: n.at,
      unread: true,
      action: r.action,
      to: r.to,
      critical: n.level === 'critical',
    } as Msg);
  }
};

const pullReport = async () => {
  try {
    const res = await fetch('/api/medical/reports');
    const json = await res.json();
    const hit = (json?.data?.list ?? []).find((r: { studyNo: string }) => r.studyNo === 'ABPM20261222007');
    if (hit?.reportNo) {
      abpmNo.value = hit.reportNo;
      abpmDigest.value = hit.digest ?? '';
      abpmVersion.value = hit.version ?? 1;
      abpmPrevNo.value = hit.history?.[0]?.reportNo ?? '';
    }
  } catch {
    /* 后端未起时保留兜底口径 */
  }
};

onMounted(() => {
  void pull();
  void pullReport();
  timer = setInterval(() => {
    void pull();
    void pullReport();
  }, 3000);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const iconOf: Record<Kind, { icon: string; color: string; bg: string }> = {
  report: { icon: 'mdi:file-document-outline', color: '#0f8f86', bg: '#e8f7f4' },
  rx: { icon: 'mdi:pill', color: '#2e8bea', bg: '#eaf3fd' },
  follow: { icon: 'mdi:calendar-clock', color: '#d9822b', bg: '#fdf3e7' },
  sys: { icon: 'mdi:bell-outline', color: '#7a6be8', bg: '#f0edfd' },
};

const all = computed<Msg[]>(() => [...live.value, ...baseMessages]);
const list = computed(() =>
  filter.value === 'all' ? all.value : all.value.filter((m) => m.kind === filter.value),
);
const unreadCount = computed(() => all.value.filter((m) => m.unread).length);
const readAll = () => all.value.forEach((m) => (m.unread = false));
const countOf = (k: 'all' | Kind) =>
  k === 'all' ? all.value.length : all.value.filter((m) => m.kind === k).length;

/** 点消息 → 落业务页；无动作的系统消息只做展开（此处给轻提示） */
const open = (m: Msg) => {
  m.unread = false;
  if (m.to) props.onOpen(m.to);
};
</script>

<template>
  <div class="nt-page">
    <header class="nt-head">
      <div class="nt-nav">
        <div class="nt-title">
          <b>消息中心</b>
          <small>{{ unreadCount }} 条未读 · 互联网医院服务通知</small>
        </div>
        <button type="button" class="nt-readall" @click="readAll">全部已读</button>
      </div>
      <div class="nt-filters">
        <button
          v-for="f in filters"
          :key="f.key"
          type="button"
          class="nt-chip"
          :class="{ on: filter === f.key }"
          @click="filter = f.key"
        >
          {{ f.label }}<i>{{ countOf(f.key) }}</i>
        </button>
      </div>
    </header>

    <section class="nt-list">
      <article v-for="m in list" :key="m.title" class="nt-item" :class="{ unread: m.unread }" @click="open(m)">
        <span
          class="nt-ic"
          :style="{
            background: m.critical ? '#fdecea' : iconOf[m.kind].bg,
            color: m.critical ? '#c0261a' : iconOf[m.kind].color,
          }"
        >
          <SvgIcon :icon="m.critical ? 'mdi:alert-octagon-outline' : iconOf[m.kind].icon" :size="18" />
        </span>
        <div class="nt-main">
          <div class="nt-line">
            <b>
              <i v-if="m.unread" class="nt-dot" />{{ m.title }}
              <em v-if="m.critical" class="nt-crit">危急值</em>
            </b>
            <small>{{ m.time }}</small>
          </div>
          <p>{{ m.desc }}</p>
          <span v-if="m.action" class="nt-act">{{ m.action }} ›</span>
          <!-- 报告类消息给两条二次入口：直接下 A4 PDF、直接扫摘要验真，不必先进报告页再找 -->
          <span v-if="m.to === 'imreport' || m.to === 'abpm'" class="nt-sub">
            <a :href="m.to === 'abpm' ? ABPM_PDF : REPORT_PDF" :download="pdfName(m.to)">下载 PDF</a>
            <a :href="m.to === 'abpm' ? abpmVerifyHref() : reportVerifyHref()">报告验真</a>
            <em v-if="m.to === 'imreport'">报告号 {{ RPT_NO }} · 摘要 {{ RPT_DIGEST }}</em>
            <em v-else>
              报告号 {{ abpmNo }}<template v-if="abpmVersion > 1"> · 第 {{ abpmVersion }} 版</template>
            </em>
            <em v-if="m.to === 'abpm' && abpmPrevNo && m.desc.includes(abpmPrevNo)" class="nt-sup">该版已作废</em>
          </span>
        </div>
      </article>
      <p v-if="!list.length" class="nt-empty">该分类暂无消息</p>
    </section>

    <p class="nt-foot">消息仅推送本人诊疗相关信息 · 危急情况请立即拨打 120</p>
    <MobileTabBar active="notice" :unread="unreadCount" @select="props.onTab" />
  </div>
</template>

<style scoped>
.nt-page {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 68px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
  overflow-x: hidden;
}
.nt-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 12px;
  color: #fff;
}
.nt-nav {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.nt-title {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nt-title b {
  font-size: 17px;
  letter-spacing: 0.5px;
}
.nt-title small {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.82);
}
.nt-readall {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.42);
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 11px;
  padding: 5px 11px;
  border-radius: 12px;
  cursor: pointer;
}
.nt-filters {
  display: flex;
  gap: 7px;
  margin-top: 12px;
  overflow-x: auto;
  scrollbar-width: none;
}
.nt-filters::-webkit-scrollbar {
  display: none;
}
.nt-chip {
  appearance: none;
  flex: none;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.9);
  font-size: 11.5px;
  padding: 5px 12px;
  border-radius: 13px;
  cursor: pointer;
}
.nt-chip i {
  font-style: normal;
  margin-left: 4px;
  font-size: 10px;
  opacity: 0.75;
}
.nt-chip.on {
  background: #fff;
  color: #0b8f96;
  border-color: #fff;
  font-weight: 600;
}
.nt-list {
  margin: 10px 12px 0;
  background: #fff;
  border-radius: 14px;
  padding: 4px 0;
  box-shadow: 0 2px 10px rgba(18, 52, 74, 0.05);
}
.nt-item {
  position: relative;
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid #f1f4f7;
  cursor: pointer;
}
.nt-item:last-of-type {
  border-bottom: 0;
}
.nt-item.unread {
  background: #fcfefe;
}
.nt-ic {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
}
.nt-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.nt-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.nt-line b {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nt-line small {
  flex: none;
  font-size: 10px;
  color: #9aa6b2;
}
.nt-item p {
  font-size: 11px;
  line-height: 1.62;
  color: #6f7d8c;
  margin: 0;
}
.nt-act {
  align-self: flex-start;
  font-size: 11px;
  color: #0b8f96;
  background: #eaf7f5;
  border-radius: 9px;
  padding: 3px 9px;
}
.nt-sub { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
.nt-sup { color: #b3715f !important; }
.nt-sub a { font-size: 10px; color: #0b8f96; text-decoration: none; border-bottom: 1px dashed #a8d8d5; }
.nt-sub em { font-style: normal; font-size: 9px; color: #a3b0bb; letter-spacing: 0.2px; }
.nt-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: #e8563f;
  vertical-align: 2px;
}
.nt-empty {
  text-align: center;
  font-size: 11.5px;
  color: #9aa6b2;
  padding: 26px 0;
}
.nt-foot {
  margin: 12px 18px 4px;
  font-size: 10px;
  color: #9aa6b2;
  text-align: center;
  line-height: 1.6;
}
.nt-crit {
  font-style: normal;
  font-size: 9px;
  color: #c0261a;
  background: #fdecea;
  border: 1px solid #f3c2bb;
  border-radius: 4px;
  padding: 0 4px;
  margin-left: 4px;
  font-weight: 500;
}
</style>
