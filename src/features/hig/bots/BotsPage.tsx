import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { botsApi, type BotSummary } from '@/features/bots/api/bots'
import { useI18n } from '@/i18n/I18nProvider'
import { Avatar, Button, Row, Section, Text } from '../design'
import { UiEmptyPane, UiPaneLoading } from '../framework'
import './bots.css'

/**
 * 机器人（HIG 分组列表，只读）。
 * 数据来自 botsApi.listMyBots()：加载中 / 失败可重试 / 空状态 / 列表四态互斥。
 * 行：头像 + 昵称，副标题 `@username · 描述`；行尾「运行中」是 tint 徽标，「已停用」是灰字。
 */
export default function BotsPage() {
  const { t } = useI18n()
  const [bots, setBots] = useState<BotSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    setBots(null)
    botsApi.listMyBots()
      .then(setBots)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  let body: ReactNode
  if (error) {
    body = (
      <div className="hig-bots-notice" role="alert">
        <Section>
          <Row
            title={t('shell.list.loadFailed')}
            subtitle={error}
            chevron={false}
            accessory={
              <Button variant="gray" size="small" onClick={load} data-testid="bots-retry">
                {t('shell.list.retry')}
              </Button>
            }
          />
        </Section>
      </div>
    )
  } else if (bots === null) {
    body = <UiPaneLoading label={t('shell.list.loading')} />
  } else if (bots.length === 0) {
    body = (
      // UiEmptyPane 自己就是滚动区（.hig-pane-body），外层只借一层拿 test id，不参与布局
      <div className="hig-bots-state" data-testid="bots-empty">
        <UiEmptyPane title={t('shell.modals.botsEmpty')} />
      </div>
    )
  } else {
    body = (
      <div className="hig-pane-body hig-bots-list">
        <Section>
          {bots.map((bot) => (
            <BotRow key={bot.bot_user_id} bot={bot} />
          ))}
        </Section>
      </div>
    )
  }

  return (
    <div className="hig-bots" data-testid="bots-page">
      <div className="hig-bots-inner">
        <header className="hig-bots-header">
          <Text as="h1" variant="title1">
            {t('shell.nav.bots')}
          </Text>
        </header>
        <div className="hig-bots-body">{body}</div>
      </div>
    </div>
  )
}

function BotRow({ bot }: { bot: BotSummary }) {
  const { t } = useI18n()
  return (
    <Row
      data-testid={`bot-row-${bot.bot_user_id}`}
      chevron={false}
      leading={<Avatar name={bot.nickname} size={36} />}
      title={bot.nickname}
      subtitle={
        <>
          <span>@{bot.username}</span>
          {bot.description ? ` · ${bot.description}` : ''}
        </>
      }
      accessory={
        bot.is_active ? (
          <span className="hig-badge" data-variant="tint">
            {t('shell.modals.active')}
          </span>
        ) : (
          <Text variant="footnote" tone="tertiary">
            {t('shell.modals.inactive')}
          </Text>
        )
      }
    />
  )
}
