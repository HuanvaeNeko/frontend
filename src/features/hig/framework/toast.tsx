import { useCallback } from 'react'
import { showToast, type ToastTone } from '../design'

export interface UiToastApi {
  show: (title: string, body?: string, tone?: ToastTone) => void
  success: (title: string, body?: string) => void
  error: (title: string, body?: string) => void
  info: (title: string, body?: string) => void
}

/**
 * 预览版的提示统一走顶部悬浮的玻璃 toast（挂在 UiRoot 里）。
 * 页面里不要再引 shadcn 的 sonner，两套提示叠在一起会很怪。
 * 返回的对象每次渲染都是新的，别把它整 个放进 useCallback / useEffect 的依赖里。
 */
export function useUiToast(): UiToastApi {
  const show = useCallback((title: string, body?: string, tone: ToastTone = 'info') => {
    showToast({ title, body, tone })
  }, [])
  return {
    show,
    success: (title, body) => show(title, body, 'success'),
    error: (title, body) => show(title, body, 'error'),
    info: (title, body) => show(title, body, 'info'),
  }
}
