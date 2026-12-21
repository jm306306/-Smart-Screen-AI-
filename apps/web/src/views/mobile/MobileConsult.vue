<script setup lang="ts">
/**
 * 患者端 · 在线问诊（图文）
 * 医生接诊 → AI 预问诊摘要 → 处方开立 → 药师审方 → 药品配送
 */
const props = defineProps<{ onBack: () => void; onOpen?: (v: 'rx' | 'pay') => void }>();

import { onMounted } from 'vue';
import { emitMedicalEvent } from './live';
onMounted(() => emitMedicalEvent('consult', { patient: '李*明', dept: '心血管内科', detail: '图文问诊接入，已同步 AI 预问诊摘要' }));

const doctor = { name: '李慧敏', title: '主任医师', dept: '心血管内科', good: '高血压、冠心病、心律失常' };

const chips = ['上传检查报告', '用药提醒', '申请转诊'];
</script>

<template>
  <div class="cs-page">
    <header class="cs-head">
      <div class="cs-nav">
        <span class="cs-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="cs-doc">
          <span class="cs-avatar">{{ doctor.name.slice(0, 1) }}</span>
          <div>
            <b>{{ doctor.name }} <small>{{ doctor.title }}</small></b>
            <em>{{ doctor.dept }} · 在线接诊中</em>
          </div>
        </div>
        <span class="cs-timer">08:32</span>
      </div>
    </header>

    <div class="cs-body">
      <p class="cs-day">12-10 上次问诊</p>

      <div class="cs-row left">
        <span class="cs-doc-avatar">{{ doctor.name.slice(0, 1) }}</span>
        <div class="cs-bubble">
          先连续 3 天早晚测血压，若持续高于 140/90 再来复诊，同时把血常规复查了。
        </div>
      </div>

      <div class="cs-row right">
        <div class="cs-bubble me">好的，我先记录几天，复查结果出来再找您。</div>
      </div>

      <p class="cs-day">今天 12:41 · 复诊</p>

      <div class="cs-row right">
        <div class="cs-bubble me">
          医生您好，我这两天早上起来头晕，自己量血压 152/96，平时没吃药。
        </div>
      </div>

      <div class="cs-ai-card">
        <div class="cs-ai-head">
          <SvgIcon icon="mdi:robot-outline" :size="14" color="#0b8f96" />
          <b>AI 预问诊摘要</b>
          <em>已同步医生</em>
        </div>
        <ul>
          <li>主诉：晨起头晕 2 天，自测血压 152/96 mmHg</li>
          <li>既往：未规律服药，无糖尿病史</li>
          <li>风险提示：暂无靶器官损害线索，建议门诊评估</li>
        </ul>
      </div>

      <div class="cs-row left">
        <span class="cs-doc-avatar">{{ doctor.name.slice(0, 1) }}</span>
        <div class="cs-bubble">
          血压确实偏高。先确认几个问题：有没有胸闷、心慌？最近熬夜或应酬多吗？家里父母有高血压吗？
        </div>
      </div>

      <div class="cs-row right">
        <div class="cs-bubble me">偶尔心慌，最近连续加班，父亲有高血压。</div>
      </div>

      <div class="cs-row right">
        <div class="cs-file">
          <SvgIcon icon="mdi:file-document-outline" :size="20" color="#0b8f96" />
          <div>
            <b>血常规报告.pdf</b>
            <small>12-17 · 已由 AI 解读</small>
          </div>
        </div>
      </div>

      <div class="cs-row left">
        <span class="cs-doc-avatar">{{ doctor.name.slice(0, 1) }}</span>
        <div class="cs-bubble">
          结合报告和症状，属于 1 级高血压初期。先开两周药，同时做 24 小时动态血压，两周后复诊调量。
        </div>
      </div>

      <div class="cs-rx" @click="props.onOpen?.('rx')">
        <div class="cs-rx-head">
          <b>电子处方</b>
          <span class="cs-rx-state">待支付 · 查看详情 ›</span>
        </div>
        <div class="cs-rx-item">
          <div>
            <b>苯磺酸氨氯地平片</b>
            <small>5mg × 28 片 · 每日 1 次，每次 1 片</small>
          </div>
          <span>¥ 32.60</span>
        </div>
        <div class="cs-rx-item">
          <div>
            <b>24 小时动态血压监测</b>
            <small>院内检查 · 预约后 3 日内完成</small>
          </div>
          <span>¥ 180.00</span>
        </div>
        <div class="cs-rx-foot">
          <span>合计 <b>¥ 212.60</b> · 医保可报 96.40</span>
          <span class="cs-rx-btn" @click.stop="props.onOpen?.('pay')">去支付</span>
        </div>
      </div>

      <div class="cs-tip">
        <SvgIcon icon="mdi:information-outline" :size="13" color="#8b97a4" />
        处方 24 小时内有效，药品支持院内自取或配送上门。
      </div>
    </div>

    <div class="cs-input">
      <div class="cs-chips">
        <span v-for="c in chips" :key="c">{{ c }}</span>
      </div>
      <div class="cs-input-row">
        <SvgIcon icon="mdi:plus-circle-outline" :size="22" color="#97a3b0" />
        <span class="cs-ph">继续描述症状…</span>
        <span class="cs-send"><SvgIcon icon="mdi:send" :size="16" color="#fff" /></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cs-page {
  min-height: 100vh; width: 100vw; max-width: 430px; margin: 0 auto;
  overflow-x: hidden; padding-bottom: 96px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.cs-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 16px;
  border-radius: 0 0 18px 18px;
}
.cs-nav { display: flex; align-items: center; gap: 8px; }
.cs-back { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }
.cs-doc { flex: 1; display: flex; align-items: center; gap: 9px; }
.cs-avatar {
  width: 36px; height: 36px; border-radius: 11px; background: rgba(255, 255, 255, 0.92);
  color: #0b8f96; font-weight: 700; display: flex; align-items: center; justify-content: center;
}
.cs-doc b { font-size: 14.5px; color: #fff; display: flex; align-items: baseline; gap: 6px; }
.cs-doc b small { font-size: 10.5px; color: rgba(255, 255, 255, 0.78); font-weight: 400; }
.cs-doc em { display: block; font-style: normal; font-size: 10.5px; color: rgba(255, 255, 255, 0.7); margin-top: 2px; }
.cs-timer { font-size: 11px; color: #e6f1ff; background: rgba(255, 255, 255, 0.16); border-radius: 9px; padding: 3px 8px; }

.cs-body { padding: 0 12px; min-height: calc(100vh - 170px); display: flex; flex-direction: column; justify-content: flex-end; }
.cs-day { text-align: center; font-size: 10px; color: #9aa6b2; margin: 12px 0; }
.cs-row { display: flex; gap: 8px; margin-bottom: 10px; }
.cs-row.right { justify-content: flex-end; }
.cs-bubble {
  max-width: 78%; padding: 10px 12px; border-radius: 4px 14px 14px 14px;
  background: #fff; font-size: 12.5px; line-height: 1.65; color: #2c3a48;
  box-shadow: 0 2px 8px rgba(16, 60, 80, 0.06);
}
.cs-bubble.me {
  background: #0fa3a3; color: #fff; border-radius: 14px 4px 14px 14px;
  box-shadow: 0 4px 10px rgba(15, 163, 163, 0.22);
}
.cs-doc-avatar {
  width: 30px; height: 30px; border-radius: 9px; flex: none;
  background: #eaf8f6; color: #0b8f96; font-size: 13px; font-weight: 700; border: 1px solid #cfece7;
  display: flex; align-items: center; justify-content: center;
}

.cs-ai-card {
  margin: 0 0 12px 38px; background: #f4fbfa; border: 1px dashed #a8e0d8;
  border-radius: 12px; padding: 10px 12px;
}
.cs-ai-head { display: flex; align-items: center; gap: 5px; }
.cs-ai-head b { font-size: 11.5px; color: #0b8f96; }
.cs-ai-head em { margin-left: auto; font-style: normal; font-size: 9.5px; color: #8b97a4; }
.cs-ai-card ul { margin: 7px 0 0; padding-left: 15px; }
.cs-ai-card li { font-size: 11px; line-height: 1.7; color: #5c6975; }

.cs-file {
  display: flex; align-items: center; gap: 9px; background: #fff;
  border-radius: 12px; padding: 9px 12px; box-shadow: 0 2px 8px rgba(16, 60, 80, 0.06);
}
.cs-file b { display: block; font-size: 12px; }
.cs-file small { font-size: 10px; color: #8b97a4; }

.cs-rx {
  margin: 4px 0 10px 38px; background: #fff; border-radius: 12px; padding: 12px;
  box-shadow: 0 6px 16px rgba(16, 60, 80, 0.08); border: 1px solid #e3f1ef;
}
.cs-rx-head { display: flex; align-items: center; justify-content: space-between; }
.cs-rx-head b { font-size: 13px; }
.cs-rx-state { font-size: 10px; color: #48b368; background: #f0faf3; border: 1px solid #ccead7; border-radius: 7px; padding: 2px 7px; }
.cs-rx-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 0; border-top: 1px dashed #eef2f6; }
.cs-rx-item b { font-size: 12px; }
.cs-rx-item small { display: block; font-size: 10px; color: #8b97a4; margin-top: 3px; line-height: 1.5; }
.cs-rx-item span { font-size: 12px; color: #22303e; }
.cs-rx-foot { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #f1f4f7; padding-top: 10px; }
.cs-rx-foot span { font-size: 11px; color: #6b7785; }
.cs-rx-foot b { font-size: 14px; color: #d9694f; }
.cs-rx-btn { background: #0fa3a3; color: #fff !important; font-size: 11.5px; padding: 6px 14px; border-radius: 14px; }

.cs-tip { display: flex; align-items: center; gap: 5px; font-size: 10px; color: #8b97a4; margin: 2px 0 0 38px; }

.cs-input {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; background: rgba(255, 255, 255, 0.97);
  border-top: 1px solid #e8edf2; padding: 8px 12px 14px; backdrop-filter: blur(8px);
}
.cs-chips { display: flex; gap: 6px; margin-bottom: 8px; overflow-x: auto; }
.cs-chips span {
  flex: none; font-size: 10.5px; color: #0b8f96; background: #edf8f6;
  border-radius: 10px; padding: 4px 9px;
}
.cs-input-row { display: flex; align-items: center; gap: 9px; background: #f3f6f8; border-radius: 20px; padding: 8px 10px; }
.cs-ph { flex: 1; font-size: 12px; color: #a3adba; }
.cs-send { width: 30px; height: 30px; border-radius: 50%; background: #0fa3a3; display: flex; align-items: center; justify-content: center; }
</style>
