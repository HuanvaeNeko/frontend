/**
 * 黑名单（HIG）：列出已拉黑的用户，行内「取消拉黑」→ 确认 / 取消。
 * 逻辑对齐旧版 `BlacklistPanel.tsx`：数据与请求都走 `friendsStore`
 * （`loadBlacklist` / `removeBlacklist`），组件只管加载 / 错误 / 行内确认的局部态。
 * 手机端没有列表栏，所以它作为「账户与安全」的一个子分区而不是独立页面。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldBan } from 'lucide-react'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Glyph, Row, Section, SectionFooter, Text } from '../../design'
import { UserAvatar } from '../../framework/UserAvatar'

/** 这些状态没有 i18n 键（旧版复用的是通用文案），先放在本地，稍后再并进 messages。 */
const LOCAL_TEXT = {
  'zh-CN': { loading: '加载中…', loadFailed: '黑名单加载失败', retry: '重试' },
  'en-US': { loading: 'Loading…', loadFailed: 'Failed to load blocked users', retry: 'Retry' },
} as const

export default function BlacklistSection() {
  const { t, locale } = useI18n()
  const text = LOCAL_TEXT[locale]
  const blacklist = useFriendsStore((s) => s.blacklist)
  const loaded = useFriendsStore((s) => s.blacklistLoaded)
  const loadBlacklist = useFriendsStore((s) => s.loadBlacklist)
  const removeBlacklist = useFriendsStore((s) => s.removeBlacklist)

  const [loading, setLoading] = useState(!loaded)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await loadBlacklist()
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('errors.friends.loadBlacklist'))
    } finally {
      setLoading(false)
    }
  }, [loadBlacklist, t])

  // 只在挂载时拉一次（store 已经有数据就不拉），失败后由「重试」触发。
  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    if (!loaded) void load()
  }, [loaded, load])

  const remove = async (userId: string) => {
    setConfirmId(null)
    setRemoving(userId)
    setRemoveError(null)
    try {
      await removeBlacklist(userId)
    } catch (err) {
      setRemoveError(err instanceof Error && err.message ? err.message : text.loadFailed)
    } finally {
      setRemoving(null)
    }
  }

  return (
    <>
      <Section data-testid="blacklist-section">
        {loading ? <SectionFooter>{text.loading}</SectionFooter> : null}
        {!loading && error ? (
          <SectionFooter className="hig-settings-state">
            <Text as="span" variant="footnote" tone="secondary" className="hig-truncate">
              {error}
            </Text>
            <Button variant="gray" size="small" onClick={() => void load()}>
              {text.retry}
            </Button>
          </SectionFooter>
        ) : null}
        {!loading && !error && blacklist.length === 0 ? (
          <Row title={t('shell.settings.blacklist.empty')} icon={<Glyph icon={ShieldBan} size={17} />} iconColor="var(--sys-gray)" chevron={false} />
        ) : null}
        {!loading && !error
          ? blacklist.map((user) => {
              const name = user.user_nickname?.trim() || user.user_id
              const confirming = confirmId === user.user_id
              return (
                <Row
                  key={user.user_id}
                  leading={<UserAvatar name={name} src={user.user_avatar_url} size={36} />}
                  title={name}
                  subtitle={`@${user.user_id} · ${t('shell.settings.blacklist.blockedAt', { date: new Date(user.created_at).toLocaleDateString(locale) })}`}
                  chevron={false}
                  accessory={
                    confirming ? (
                      <>
                        <Button variant="prominent" size="small" destructive disabled={removing !== null} onClick={() => void remove(user.user_id)}>
                          {t('shell.settings.blacklist.confirm')}
                        </Button>
                        <Button variant="plain" size="small" disabled={removing !== null} onClick={() => setConfirmId(null)}>
                          {t('shell.settings.blacklist.cancel')}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="gray"
                        size="small"
                        disabled={removing !== null}
                        onClick={() => {
                          setConfirmId(user.user_id)
                          setRemoveError(null)
                        }}
                      >
                        {t('shell.settings.blacklist.remove')}
                      </Button>
                    )
                  }
                />
              )
            })
          : null}
        {removeError ? (
          <SectionFooter className="hig-settings-state">
            <Text as="span" variant="footnote" className="hig-settings-state-error">
              {t('shell.settings.blacklist.removeFailed')}: {removeError}
            </Text>
          </SectionFooter>
        ) : null}
      </Section>
      <SectionFooter>
        <Text as="span" variant="footnote" tone="secondary">
          {t('shell.settings.blacklist.hint')}
        </Text>
      </SectionFooter>
    </>
  )
}
