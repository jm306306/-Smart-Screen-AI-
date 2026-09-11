/**
 * 拖拽弹窗 Composable (优化重构版)
 *
 * @author AURA-X
 * @version 4.0.0
 *
 * 改进点：
 * 1. 简化状态管理，使用状态机模式
 * 2. 统一样式应用逻辑
 * 3. 优化性能，减少不必要的 DOM 操作
 * 4. 增强错误处理和边界情况
 * 5. 更清晰的代码结构和注释
 */
import { useDebounceFn, useDraggable } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'

import { px2viewport } from './utils/fit'
import { getUuid } from './utils/index'

// ==================== 常量定义 ====================

/** 默认样式配置 */
const DEFAULT_STYLES = Object.freeze({
  width: 1200,
  height: 'auto',
  center: true,
  top: 0,
  left: 0,
  minWidth: 300,
  minHeight: 200,
})

/** 边界留白（像素） */
const BOUNDARY_MARGIN = 10

/** 全屏模式边距（像素）- 确保在不同分辨率和DPI缩放下保持一致的视觉边距 */
const FULLSCREEN_MARGIN = 20

/** Z-Index 配置 */
const Z_INDEX = Object.freeze({
  BASE: 2500,
  ACTIVE: 2600,
})

/** 弹窗状态枚举 */
const DialogState = Object.freeze({
  HIDDEN: 'hidden', // 隐藏
  INITIALIZING: 'initializing', // 初始化中
  CENTERED: 'centered', // 居中显示
  POSITIONED: 'positioned', // 自定义位置
  DRAGGING: 'dragging', // 拖拽中
  DRAGGED: 'dragged', // 已拖拽
  FULLSCREEN: 'fullscreen', // 全屏
})

// ==================== 工具函数 ====================

/**
 * 解析 CSS 样式字符串
 * @param {string} styleString - CSS 样式字符串，如 "left:258px;top:140px;"
 * @returns {Object} 解析后的样式对象
 */
function parseCSSString(styleString) {
  if (!styleString) return {}

  const result = {}
  const styleStr = String(styleString)

  // 使用更健壮的解析方式
  styleStr.split(';').forEach((rule) => {
    const [key, value] = rule.split(':').map((s) => s.trim())
    if (key && value) {
      result[key] = value
    }
  })

  return result
}

/**
 * 安全地应用样式到元素
 * @param {HTMLElement} element - 目标元素
 * @param {Object} styles - 样式对象
 */
function applyStyles(element, styles) {
  if (!element || !styles) return

  Object.entries(styles).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      element.style[key] = value
    }
  })
}

// ==================== 核心 Composable ====================

/**
 * 拖拽弹窗 Hook
 *
 * @param {Object} props - 组件 props 对象
 * @param {Function} emit - 组件 emit 函数
 * @returns {Object} 返回弹窗相关的响应式数据和方法
 */
export function useDialogDrag(props, emit) {
  // ==================== Props 转换 ====================

  const visible = toRef(props, 'visible')
  const dragHeader = toRef(props, 'dragHeader')
  const center = toRef(props, 'center')
  const fullscreen = toRef(props, 'fullscreen')

  // ==================== 响应式状态 ====================

  // DOM 引用
  const dialogRef = ref(null)
  const dragHandleRef = ref(null)

  // 弹窗状态
  const dialogState = ref(DialogState.HIDDEN)
  const isReady = ref(false)

  // 唯一标识
  const instanceId = getUuid()
  const handleClass = `drag_handler_${instanceId}`
  const uniqueId = instanceId

  // 事件监听器
  let resizeHandler = null

  // ==================== 计算属性 ====================

  /** 弹窗是否可见 */
  const isVisible = computed(() => visible.value)

  /** 是否处于全屏状态 */
  const isFullscreen = computed(() => dialogState.value === DialogState.FULLSCREEN)

  /** 是否已被用户拖拽过 */
  const isDragged = computed(() => dialogState.value === DialogState.DRAGGED)

  /** 是否正在拖拽 */
  const isDragging = computed(() => dialogState.value === DialogState.DRAGGING)

  /** 合并后的样式配置 */
  const styleOptions = computed(() => {
    if (isFullscreen.value) {
      return {
        ...DEFAULT_STYLES,
        // 使用固定边距确保在不同DPI缩放下保持一致的视觉边距
        // 每边40px边距,无论分辨率和缩放比例如何都保持统一的视觉效果
        width: window.innerWidth - FULLSCREEN_MARGIN * 2,
        height: window.innerHeight - FULLSCREEN_MARGIN * 2,
        center: true,
      }
    }
    return {
      ...DEFAULT_STYLES,
      ...(props.styles || {}),
      center: center.value,
    }
  })

  /** 拖拽区域的鼠标样式 */
  const dragCursorStyle = computed(() => {
    // 全屏时禁用拖拽，显示默认鼠标样式
    if (isFullscreen.value) {
      return 'default'
    }
    // 正在拖拽时显示抓取状态
    if (isDragging.value) {
      return 'grabbing'
    }
    // 可拖拽时显示可抓取状态
    return 'grab'
  })

  // ==================== 拖拽功能 ====================

  const { style: draggableStyle, isDragging: vueUseDragging } = useDraggable(dialogRef, {
    initialValue: { x: 0, y: 0 },
    handle: dragHeader.value ? dragHandleRef : undefined,
    // 全屏时禁用拖拽
    disabled: computed(() => isFullscreen.value),
    onStart: handleDragStart,
    onEnd: handleDragEnd,
  })

  /**
   * 拖拽开始处理
   */
  function handleDragStart() {
    const element = dialogRef.value
    if (!element) return

    // 更新状态
    dialogState.value = DialogState.DRAGGING

    // 如果是居中状态，转换为绝对定位
    if (element.style.transform?.includes('translate(-50%, -50%)')) {
      const rect = element.getBoundingClientRect()
      applyStyles(element, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        transform: 'none',
      })
    }

    // 提升 z-index
    manageZIndex(element)
  }

  /**
   * 拖拽结束处理
   */
  function handleDragEnd() {
    dialogState.value = DialogState.DRAGGED
    nextTick(() => adjustBoundary())
  }

  /**
   * 监听拖拽样式变化
   */
  watch(
    draggableStyle,
    (styleString) => {
      if (!dialogRef.value || !styleString || !vueUseDragging.value) return

      const styles = parseCSSString(styleString)
      applyStyles(dialogRef.value, {
        left: styles.left,
        top: styles.top,
        transform: 'none', // 确保不与居中的 transform 冲突
      })
    },
    { immediate: true },
  )

  // ==================== 样式管理 ====================

  /**
   * 计算弹窗样式
   * @returns {Object} 样式对象
   */
  function computeDialogStyle() {
    const { width, height, center, top, left } = styleOptions.value

    // 数值（设计稿基准 1920×1080）→ 换算 vw/vh（大屏场景，1920 宽下视觉等价）；
    // 字符串（'440px' / '22vw' / 'auto' 等）→ 原样保留（浏览器应用场景固定尺寸，避免小窗口下被换算失真）
    const style = {
      width: typeof width === 'number' ? px2viewport(width, 'width') : width,
      height: height === 'auto' ? 'auto' : typeof height === 'number' ? px2viewport(height, 'height') : height,
    }

    // 只有在未拖拽状态下才应用初始位置
    if (dialogState.value !== DialogState.DRAGGED) {
      if (center) {
        style.top = '50%'
        style.left = '50%'
        style.transform = 'translate(-50%, -50%)'
      } else {
        style.top = typeof top === 'number' ? px2viewport(top, 'top') : top
        style.left = typeof left === 'number' ? px2viewport(left, 'left') : left
        style.transform = 'none'
      }
    }

    return style
  }

  /**
   * 应用样式到弹窗
   * @param {Object} options - 选项
   * @param {boolean} options.onlySize - 仅更新尺寸
   * @param {boolean} options.force - 强制更新位置
   */
  function applyDialogStyle({ onlySize = false, force = false } = {}) {
    const element = dialogRef.value
    if (!element) return

    const style = computeDialogStyle()

    // 更新尺寸
    applyStyles(element, {
      width: style.width,
      height: style.height,
    })

    // 更新位置（仅在未拖拽或强制更新时）
    if (!onlySize && (dialogState.value !== DialogState.DRAGGED || force)) {
      applyStyles(element, {
        top: style.top,
        left: style.left,
        transform: style.transform,
      })
    }

    // 边界检查
    if (!onlySize) {
      nextTick(() => adjustBoundary())
    }
  }

  /**
   * 调整弹窗位置，确保不超出视口
   */
  function adjustBoundary() {
    const element = dialogRef.value
    if (!element) return

    const rect = element.getBoundingClientRect()
    const { innerWidth: vw, innerHeight: vh } = window

    const adjustments = {}
    let needsAdjustment = false

    // 计算需要的调整
    if (rect.right > vw) {
      adjustments.left = `${vw - rect.width - BOUNDARY_MARGIN}px`
      needsAdjustment = true
    } else if (rect.left < 0) {
      adjustments.left = `${BOUNDARY_MARGIN}px`
      needsAdjustment = true
    }

    if (rect.bottom > vh) {
      adjustments.top = `${vh - rect.height - BOUNDARY_MARGIN}px`
      needsAdjustment = true
    } else if (rect.top < 0) {
      adjustments.top = `${BOUNDARY_MARGIN}px`
      needsAdjustment = true
    }

    // 应用调整
    if (needsAdjustment) {
      applyStyles(element, {
        ...adjustments,
        transform: 'none',
      })
      dialogState.value = DialogState.DRAGGED
    }
  }

  /**
   * 管理多弹窗的 z-index
   * @param {HTMLElement} currentDialog - 当前弹窗元素
   */
  function manageZIndex(currentDialog) {
    const allDialogs = document.querySelectorAll('.baseDragDialog_container')
    if (allDialogs.length <= 1) return

    allDialogs.forEach((dialog) => {
      dialog.style.zIndex = dialog === currentDialog ? Z_INDEX.ACTIVE : Z_INDEX.BASE
    })
  }

  // ==================== 公共方法 ====================

  /**
   * 切换全屏
   */
  function toggleFullscreen() {
    dialogState.value = isFullscreen.value ? DialogState.CENTERED : DialogState.FULLSCREEN
    nextTick(() => applyDialogStyle({ force: true }))
  }

  /**
   * 关闭弹窗
   */
  function handleClose() {
    emit('update:visible', false)
    emit('handleClose')
  }

  /**
   * 重置弹窗状态
   */
  function reset() {
    // 如果有 fullscreen prop，优先使用它
    if (fullscreen.value !== undefined) {
      dialogState.value = fullscreen.value ? DialogState.FULLSCREEN : DialogState.CENTERED
    } else {
      dialogState.value = styleOptions.value.center ? DialogState.CENTERED : DialogState.POSITIONED
    }
  }

  // ==================== 生命周期 ====================

  /**
   * 初始化
   */
  function initialize() {
    if (!isVisible.value) return

    reset()
    isReady.value = false
    nextTick(() => {
      applyDialogStyle()
      isReady.value = true
    })
  }

  /**
   * 清理资源
   */
  function cleanup() {
    if (resizeHandler) {
      window.removeEventListener('resize', resizeHandler)
      resizeHandler = null
    }
  }

  // ==================== 监听器 ====================

  // 监听显示状态
  watch(
    isVisible,
    (visible) => {
      if (visible) {
        initialize()
      } else {
        dialogState.value = DialogState.HIDDEN
        isReady.value = false
      }
    },
    { immediate: true },
  )

  // 监听尺寸变化（合并宽度和高度的监听）
  watch(
    () => [styleOptions.value.width, styleOptions.value.height],
    ([newWidth, newHeight], [oldWidth, oldHeight]) => {
      if ((newWidth !== oldWidth || newHeight !== oldHeight) && isVisible.value) {
        const shouldReposition = dialogState.value !== DialogState.DRAGGED && styleOptions.value.center
        applyDialogStyle({
          onlySize: !shouldReposition,
          force: shouldReposition,
        })
      }
    },
  )

  // 监听居中配置变化
  watch(
    () => styleOptions.value.center,
    (newVal, oldVal) => {
      if (newVal !== oldVal && isVisible.value && dialogState.value !== DialogState.DRAGGED) {
        nextTick(() => applyDialogStyle({ force: true }))
      }
    },
  )

  // 监听 fullscreen prop 变化
  watch(
    fullscreen,
    (val) => {
      if (val !== undefined) {
        dialogState.value = val ? DialogState.FULLSCREEN : DialogState.CENTERED
        nextTick(() => applyDialogStyle({ force: true }))
      }
    },
    { immediate: true },
  )

  // ==================== 生命周期钩子 ====================

  onMounted(() => {
    initialize()

    // 窗口大小变化监听（防抖）
    resizeHandler = useDebounceFn(() => {
      if (isVisible.value) {
        adjustBoundary()
      }
    }, 200)

    window.addEventListener('resize', resizeHandler)
  })

  onBeforeUnmount(() => {
    cleanup()
  })

  // ==================== 返回 API ====================

  return {
    // DOM 引用
    dialogRef,
    dragHandleRef,

    // 状态
    isReady,
    isFullscreen,
    isDragging,
    isDragged,
    dialogState,

    // 配置
    styleOptions,
    handleClass,
    uniqueId,
    dragCursorStyle,

    // 方法
    handleClose,
    toggleFullscreen,
    applyDialogStyle,
    adjustBoundary,
    reset,
  }
}
