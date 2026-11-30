import { Copy } from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Glyph, IconButton, Sheet, Text } from '../design'
import { useUiToast } from '../framework'

export interface SecretField {
  label: string
  value: string
}

/**
 * 客户端凭据 Sheet（替代旧版 SecretDisplay）。
 * 密钥只显示这一次，所以这块玻璃不能被 Escape / 点遮罩误关——Sheet 传 dismissible={false}，
 * 关闭路径只有页脚的「我已保存」。复制走系统剪贴板，结果用 toast 反馈。
 */
export function SecretSheet({ title, fields, open, onClose }: { title: string; fields: readonly SecretField[]; open: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const toast = useUiToast()

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('shell.oauth.clients.copied'))
    } catch {
      toast.error(t('shell.oauth.clients.copyFailed'))
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissible={false}
      title={title}
      footer={
        <Button variant="prominent" onClick={onClose} data-testid="oauth-secret-saved">
          {t('shell.oauth.clients.saved')}
        </Button>
      }
    >
      <div className="hig-secret" data-testid="oauth-secret">
        <Text as="p" variant="callout" tone="secondary">
          {t('shell.oauth.clients.secretWarning')}
        </Text>
        <dl className="hig-secret-fields">
          {fields.map((field) => (
            <div key={field.label} className="hig-secret-field">
              <dt>{field.label}</dt>
              <dd>
                <code>{field.value}</code>
                <IconButton label={`${t('shell.oauth.clients.copy')} ${field.label}`} variant="gray" onClick={() => void copy(field.value)}>
                  <Glyph icon={Copy} size={17} />
                </IconButton>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Sheet>
  )
}
