import { render } from '@testing-library/react'
import { useRef } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import type { AppLocale } from '../messages'
import { I18nProvider, useI18n } from '../I18nProvider'

/** 记下首帧的 locale（水合前服务端渲染出来的那个）和渲染次数 */
function Probe({ onFirst }: { onFirst: (locale: AppLocale, text: string) => void }) {
  const { locale, t } = useI18n()
  const seen = useRef(false)
  if (!seen.current) {
    seen.current = true
    onFirst(locale, t('landing.hero.title'))
  }
  renders.push(t('landing.hero.title'))
  return <span>{t('landing.hero.title')}</span>
}

let renders: string[] = []
const ZH = '聊天、开会、AI 助手，在一个窗口里。'
const EN = 'Chat, meet, and ask AI — in one window.'

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.getState().resetSettings()
  renders = []
})

describe('I18nProvider —— initialLocale 决定 SSR / 首帧的语言', () => {
  it('不传时默认中文（现有用法与测试不受影响）', () => {
    let first: [AppLocale, string] | null = null
    useSettingsStore.setState({ language: 'zh-CN' })
    const { getByText } = render(
      <I18nProvider>
        <Probe onFirst={(l, t) => (first = [l, t])} />
      </I18nProvider>,
    )
    expect(first).toEqual(['zh-CN', ZH])
    expect(getByText(ZH)).toBeInTheDocument()
  })

  it('传 en-US：首帧就是英文，和 SSR 的 HTML 一致；store 也是 en-US 时不会再切一次', () => {
    let first: [AppLocale, string] | null = null
    useSettingsStore.setState({ language: 'en-US' })
    const { getByText } = render(
      <I18nProvider initialLocale="en-US">
        <Probe onFirst={(l, t) => (first = [l, t])} />
      </I18nProvider>,
    )
    expect(first).toEqual(['en-US', EN])
    expect(getByText(EN)).toBeInTheDocument()
    // 首帧与水合后的值相同：setLocale 是同一个值，React 跳过重渲染——没有闪替
    expect(renders).toEqual([EN])
  })

  it('水合后 localStorage 的偏好仍然优先：cookie 说 en-US、store 说 zh-CN → 挂载后切到中文', () => {
    let first: [AppLocale, string] | null = null
    useSettingsStore.setState({ language: 'zh-CN' })
    const { getByText } = render(
      <I18nProvider initialLocale="en-US">
        <Probe onFirst={(l, t) => (first = [l, t])} />
      </I18nProvider>,
    )
    expect(first).toEqual(['en-US', EN])
    expect(getByText(ZH)).toBeInTheDocument()
    expect(renders).toEqual([EN, ZH])
  })
})
