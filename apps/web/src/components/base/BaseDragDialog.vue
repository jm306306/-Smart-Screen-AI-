<template>
  <Teleport to="body" :disabled="!appendToBody">
    <div
      v-if="visible"
      :key="uniqueId"
      :ref="(el) => (dialogRef = el)"
      :class="['baseDragDialog_container', { 'is-ready': isReady }]"
      role="dialog"
      :aria-label="title || '对话框'"
    >
      <!-- 标题栏 -->
      <div
        :ref="(el) => (dragHandleRef = el)"
        :class="['dialog_title', handleClass]"
        :style="{ cursor: dragCursorStyle }"
      >
        <slot name="header">
          <span class="title">
            <img class="title-icon" src="./imgs/dialog/panelBase/title_bg_point_01@2x.png" alt="" />
            <span class="title-text">{{ title }}</span>
          </span>
        </slot>
      </div>

      <!-- 操作按钮（放在标题栏外面，避免被拖拽句柄拦截点击事件） -->
      <div class="dialog_actions">
        <slot
          name="actions"
          :is-fullscreen="isFullscreen"
          :toggle-fullscreen="toggleFullscreen"
          :handle-close="handleClose"
        >
          <button
            v-if="showFullscreen"
            type="button"
            class="action-btn fullscreen-btn"
            :aria-label="isFullscreen ? '退出全屏' : '全屏'"
            :title="isFullscreen ? '退出全屏' : '全屏'"
            @click.stop="toggleFullscreen"
          >
            <span class="icon-text">&#9744;</span>
          </button>
          <button
            v-if="closable"
            type="button"
            class="action-btn close-btn"
            aria-label="关闭"
            title="关闭"
            @click.stop="handleClose"
          >
            <span class="icon-text">&#10005;</span>
          </button>
        </slot>
      </div>

      <!--
        主体区：标题栏以下整块
        - content：业务内容（可滚动）
        - footer：可选底栏（取消/确认等）；不传 #footer 时不渲染，兼容纯查看/视频窗
      -->
      <div class="dialog_body">
        <div class="dialog_content">
          <slot></slot>
        </div>
        <div v-if="$slots.footer" class="dialog_footer">
          <slot name="footer" :handle-close="handleClose" />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue'
import { useDialogDrag } from './useDialogDrag'

// Props定义
const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  title: {
    type: String,
    default: '',
  },
  closable: {
    type: Boolean,
    default: true,
  },
  center: {
    type: Boolean,
    default: true,
  },
  dragHeader: {
    type: Boolean,
    default: true,
  },
  fullscreen: {
    type: Boolean,
    default: undefined,
  },
  showFullscreen: {
    type: Boolean,
    default: false,
  },
  styles: {
    type: Object,
    default: () => ({}),
  },
  data: {
    type: Object,
    default: () => ({}),
  },
  appendToBody: {
    type: Boolean,
    default: true,
  },
})

// Emits定义
const emit = defineEmits(['update:visible', 'update:fullscreen', 'handleClose'])

// 使用拖拽功能
const {
  dialogRef,
  dragHandleRef,
  handleClass,
  uniqueId,
  isReady,
  isFullscreen,
  dragCursorStyle,
  handleClose,
  toggleFullscreen,
} = useDialogDrag(props, emit)

// 暴露方法给父组件
defineExpose({
  toggleFullscreen,
  isFullscreen,
})
</script>

<style lang="scss" scoped>
.baseDragDialog_container {
  --form-control-bg: rgb(0 25 61);
  --form-control-border-color: rgb(37 70 127);
  --form-control-placeholder-color: #5b769f;
  --form-control-text-color: #b2dfff;

  position: fixed; /* 使用 fixed 定位避免撑大 body */
  top: 50%;
  left: 50%;
  z-index: 2500;
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 20px); /* 限制最大宽度 */
  max-height: calc(100vh - 20px); /* 限制最大高度 */
  pointer-events: auto;
  background: rgb(0 33 79 / 95%);
  border: 1px solid rgb(100 187 255 / 100%);
  border-radius: 6px;
  opacity: 0;
  transform: translate(-50%, -50%);
  transition: opacity 0.1s ease-in-out;

  &.is-ready {
    opacity: 1;
  }

  & > .dialog_title {
    position: relative;
    z-index: 1;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    width: 100%;
    height: 44px;
    padding: 0 72px 0 20px;
    user-select: none; /* 防止拖拽时选中文本 */
    background-image: linear-gradient(0deg, rgb(0 147 255 / 70%) 0%, rgb(0 47 60 / 20%) 100%);
    border-bottom: 1px solid rgb(101 183 255 / 28%);
    border-radius: 5px 5px 0 0;
    box-shadow: inset 0 -1px 0 rgb(255 255 255 / 8%);

    /* cursor 样式由 dragCursorStyle 动态控制 */
    .title {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      min-width: 0;
      max-width: 100%;
      height: 100%;
      overflow: hidden;
    }

    .title-icon {
      flex-shrink: 0;
      width: 22px;
      height: 22px;
    }

    .title-text {
      min-width: 0;
      margin-left: 4px;
      overflow: hidden;
      text-overflow: ellipsis;
      font-family: 'PingFang SC', sans-serif;
      font-size: 24px;
      line-height: 1;
      color: transparent;
      letter-spacing: 1px;
      white-space: nowrap;
      text-shadow: 2px 2px 6px rgb(0 0 0 / 20%);
      background: linear-gradient(to top, #009aff 0%, #fff 60%, #fff 100%);
      background-clip: text;
    }
  }

  // 操作按钮容器
  .dialog_actions {
    position: absolute;
    top: 10px;
    right: 12px;
    z-index: 10; /* 确保在标题栏之上 */
    display: flex;
    gap: 8px;
    align-items: center;
    pointer-events: none; /* 容器不拦截事件 */

    // 标题栏操作按钮沿用安全弹窗的轻量关闭按钮样式（全屏 / 关闭共用）
    .action-btn {
      .icon-text { font-size: 14px; line-height: 1; }
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      font-size: 20px;
      line-height: 1;
      color: rgb(255 255 255 / 75%);
      pointer-events: auto; /* 按钮可以接收点击事件 */
      cursor: pointer;
      background: transparent;
      border: none;
      border-radius: 4px;
      transition: all 0.2s;

      &:hover {
        color: #fff;
        background: rgb(255 255 255 / 10%);
      }

      &:active {
        transform: scale(0.95);
      }
    }
  }

  // 标题下主体：content + 可选 footer，用 flex 分配高度，避免 footer 叠在内容上
  & > .dialog_body {
    position: relative;
    z-index: 1;
    display: flex;
    flex: 1;
    flex-direction: column;
    width: 100%;
    min-height: 0;
    pointer-events: auto;
    background: linear-gradient(180deg, rgb(8 40 88 / 16%) 0%, rgb(8 40 88 / 0%) 100%);
  }

  // 内容区：占满 body 剩余高度；业务侧 height:100% 仍相对此层生效
  .dialog_content {
    position: relative;
    box-sizing: border-box;
    flex: 1;
    width: 100%;
    min-height: 0;
    overflow: hidden;
  }

  // 底栏：仅在使用 #footer 时出现；统一内边距与居中对齐，按钮样式仍由业务控制
  .dialog_footer {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 12px 24px 20px;
    border-top: 1px solid rgb(101 183 255 / 16%);
  }

  :deep(.el-popover) {
    z-index: 2601 !important;
  }
}
</style>
