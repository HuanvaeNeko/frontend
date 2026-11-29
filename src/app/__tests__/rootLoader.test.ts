import { describe, expect, it } from 'vitest'
import { loader, shouldRevalidate } from '../root'

/** happy-dom 的 Request 在构造时会丢掉 init.headers 里的 cookie（当作禁止改的请求头），只能事后 set */
function requestWithCookies(cookie: string, acceptLanguage?: string) {
  const request = new Request('http://localhost/')
  request.headers.set('cookie', cookie)
  if (acceptLanguage) request.headers.set('accept-language', acceptLanguage)
  return request
}

describe('根 loader：SSR 语言来自 app-language cookie', () => {
  it('没 cookie → 默认中文', () => {
    expect(loader({ request: new Request('http://localhost/') } as never)).toEqual({ locale: 'zh-CN' })
  })

  it('带 app-language=en-US → 英文（浏览器语言 / Accept-Language 不参与）', () => {
    const request = requestWithCookies('app-theme=dark; app-language=en-US', 'zh-CN,zh;q=0.9')
    expect(loader({ request } as never)).toEqual({ locale: 'en-US' })
  })

  it('带 app-language=zh-CN → 中文（哪怕浏览器是英文）', () => {
    const request = requestWithCookies('app-language=zh-CN', 'en-US')
    expect(loader({ request } as never)).toEqual({ locale: 'zh-CN' })
  })

  it('客户端导航时不重跑（shouldRevalidate 恒为 false）', () => {
    expect(shouldRevalidate()).toBe(false)
  })
})
