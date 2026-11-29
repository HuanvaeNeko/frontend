/**
 * `<head>` 内联防闪脚本（root.tsx 注入；内容是静态字面量，不含任何用户输入）。
 * 先做上期的明暗 class 切换，再读 `huanvae.theme`：preset 为 custom 且有快照时，
 * 按 isDark 把对应那份逐条 setProperty。只赋值不计算——culori 不进内联脚本（spec §4.3）。
 *
 * 「界面动画」开关也在首帧前落成 `reduce-motion` class：关了动画的用户，首屏 hero 的
 * CSS 入场动画不该先播一遍、等 SettingsSync 水合后才被叫停（会看到一次「动一半突然定格」）。
 */
export const themeInitScript = `
(() => {
  try {
    const raw = localStorage.getItem('app-settings')
    const parsed = raw ? JSON.parse(raw) : null
    const state = parsed?.state || {}
    const theme = state.theme || 'auto'
    const root = document.documentElement
    const isDark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    root.classList.toggle('dark', isDark)
    root.style.colorScheme = isDark ? 'dark' : 'light'
    // 与 SettingsSync 的 animationsEnabled 分支保持一致（undefined = 默认开）
    const reduceMotion = state.animationsEnabled === false
    root.classList.toggle('reduce-motion', reduceMotion)
    root.style.setProperty('--animation-duration', reduceMotion ? '0' : '1')
    const themeRaw = localStorage.getItem('huanvae.theme')
    const themeState = themeRaw ? JSON.parse(themeRaw)?.state : null
    const snapshot = themeState && themeState.config && themeState.config.preset === 'custom' ? themeState.snapshot : null
    const vars = snapshot ? (isDark ? snapshot.dark : snapshot.light) : null
    if (vars && typeof vars === 'object') {
      for (const name of Object.keys(vars)) {
        if (name.startsWith('--') && typeof vars[name] === 'string') root.style.setProperty(name, vars[name])
      }
    }
  } catch {}
})();
`
