import { vi } from 'vitest'

/**
 * 各测试文件共用的 mock 工厂。`vi.hoisted` 的变量不能从别的模块导出（vitest 限制），
 * 所以 spy 在每个测试文件里声明，这里只提供「拿到 spy 后构造模块」的工厂。
 * `vi.mock` 必须写成 `vi.mock(path, () => factory(...))`，工厂在首次 import 时才执行。
 */

export type MockSpies = ReturnType<typeof makeSpies>

/** 在测试文件里用 `const spies = vi.hoisted(makeSpies)` 声明 */
export function makeSpies() {
  return {
    getMessages: vi.fn(),
    getGroupMessages: vi.fn(),
    sendMessage: vi.fn(),
    sendGroupMessage: vi.fn(),
    deleteMessage: vi.fn(),
    recallMessage: vi.fn(),
    uploadFile: vi.fn(),
    getPresignedUrl: vi.fn(),
    getFriendFilePresignedUrl: vi.fn(),
    setActiveChat: vi.fn(),
    markConversationRead: vi.fn(),
    push: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastInfo: vi.fn(),
  }
}

export function resetSpies(spies: MockSpies) {
  for (const fn of Object.values(spies)) fn.mockReset()
}

export const messagesApiFactory = (s: MockSpies) => ({
  messagesApi: { getMessages: s.getMessages, sendMessage: s.sendMessage, deleteMessage: s.deleteMessage, recallMessage: s.recallMessage },
})
export const groupMessagesApiFactory = (s: MockSpies) => ({
  groupMessagesApi: { getMessages: s.getGroupMessages, sendMessage: s.sendGroupMessage, deleteMessage: s.deleteMessage, recallMessage: s.recallMessage },
})
export const realtimeFactory = (s: MockSpies) => ({ setActiveChat: s.setActiveChat, markConversationRead: s.markConversationRead })
export const navigationFactory = (s: Pick<MockSpies, 'push'> & { back?: MockSpies['push'] }) => ({
  useRouter: () => ({ push: s.push, replace: vi.fn(), back: s.back ?? vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
})
/** 真实 useUiToast 返回的是稳定引用（useCallback），mock 也必须稳定，否则依赖它的 effect 会每轮重跑 */
export const toastFactory = (s: Pick<MockSpies, 'toastSuccess' | 'toastError' | 'toastInfo'>) => {
  const api = { show: s.toastInfo, success: s.toastSuccess, error: s.toastError, info: s.toastInfo }
  return { useUiToast: () => api }
}
export const storageApiFactory = (s: Pick<MockSpies, 'uploadFile' | 'getPresignedUrl' | 'getFriendFilePresignedUrl'>) => ({
  storageApi: { uploadFile: s.uploadFile, getPresignedUrl: s.getPresignedUrl, getFriendFilePresignedUrl: s.getFriendFilePresignedUrl },
})
/** i18n：返回 key 本身，带参数时追加 `:k=v`，方便断言「N 条新消息」的 N */
export const i18nFactory = () => {
  // 真实 useI18n 的 t 按 locale 记忆化，引用稳定；mock 也要稳定，否则 useCallback/useEffect 依赖会每轮失效
  const value = {
    locale: 'zh-CN',
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key,
  }
  return { useI18n: () => value }
}
