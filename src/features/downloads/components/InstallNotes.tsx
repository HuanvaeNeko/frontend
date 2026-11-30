import { Glyph, Text } from '@/features/hig/design'
import { messages, type AppLocale } from '@/i18n/messages'
import { Terminal } from 'lucide-react'
import { CopyButton, type Translate } from './CopyButton'

type NotesPlatform = 'windows' | 'mac' | 'linux' | 'android' | 'web'

/**
 * 安装说明的条目在字典里是数组，`t()` 只会返回字符串（非字符串值原样吐 key），
 * 所以这里直接按 `locale` 读同一份字典，不走 `t()`。
 */
export function notesFor(locale: AppLocale, platform: NotesPlatform): readonly string[] {
  return messages[locale].downloads.notes[platform] ?? []
}

interface InstallNotesProps {
  platform: NotesPlatform
  locale: AppLocale
  t: Translate
}

/** 安装说明：标题 + 项目符号列表；Linux 另加一块终端命令（等宽、可整条复制）。 */
export function InstallNotes({ platform, locale, t }: InstallNotesProps) {
  const notes = notesFor(locale, platform)
  const commands =
    platform === 'linux'
      ? [
          { id: 'appimage', text: t('downloads.commands.appimage') },
          { id: 'deb', text: t('downloads.commands.deb') },
        ]
      : []

  return (
    <div className="dl-notes">
      <section className="hig-section dl-notes-list" aria-labelledby="dl-notes-title">
        <h2 className="hig-section-header dl-section-title" id="dl-notes-title">
          {t('downloads.notes.title')}
        </h2>
        <ul className="dl-bullets">
          {notes.map((note) => (
            <li key={note}>
              <Text as="span">{note}</Text>
            </li>
          ))}
        </ul>
      </section>
      {commands.length > 0 ? (
        <section className="hig-section dl-commands" aria-labelledby="dl-commands-title">
          <h2 className="hig-section-header dl-section-title dl-commands-title" id="dl-commands-title">
            <Glyph icon={Terminal} size={17} />
            {t('downloads.commands.title')}
          </h2>
          {commands.map((command) => (
            <div key={command.id} className="dl-command-row">
              <code className="dl-mono dl-command-text">{command.text}</code>
              <CopyButton
                value={command.text}
                copyLabel={t('downloads.copy')}
                copiedLabel={t('downloads.copied')}
                ariaLabel={`${t('downloads.copy')} ${command.text}`}
              />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}
