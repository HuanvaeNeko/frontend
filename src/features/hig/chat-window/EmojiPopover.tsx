import { Smile } from 'lucide-react'
import { useRef, useState } from 'react'
import { useI18n } from '@/i18n/I18nProvider'
import { Glyph, IconButton, Text } from '../design'
import { ComposerPopover } from './ComposerPopover'
import { EMOJI_CATEGORIES, type EmojiCategory } from './emojiData'

const CATEGORY_ORDER: EmojiCategory[] = ['frequently', 'faces', 'gestures', 'hearts', 'items']
const EMOJI_SIZE = 28

interface EmojiPopoverProps {
  onPick: (emoji: string) => void
}

/**
 * 表情选择器：输入栏上方的一块小玻璃，顶部分类切换（iMessage 的分段式），下面 10 列表情，
 * 点一个就插到光标处并关闭。渲染走 HigPortal（和 Menu 一样浮在 .hig 根下，不受面板 overflow 裁切）。
 */
export function EmojiPopover({ onPick }: EmojiPopoverProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<EmojiCategory>('frequently')
  const anchorRef = useRef<HTMLSpanElement>(null)

  const pick = (emoji: string) => {
    onPick(emoji)
    setOpen(false)
  }

  return (
    <>
      <span ref={anchorRef} className="inline-flex">
        <IconButton label={t('chat.window.emoji')} data-testid="emoji-button" onClick={() => setOpen((value) => !value)}>
          <Glyph icon={Smile} />
        </IconButton>
      </span>
      <ComposerPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        align="end"
        role="dialog"
        aria-label={t('chat.window.emoji')}
        testId="emoji-popover"
        className="p-2"
      >
        <div role="tablist" aria-label={t('chat.window.emoji')} className="flex gap-0.5 rounded-full p-0.5" style={{ background: 'var(--fill-quaternary)' }}>
          {CATEGORY_ORDER.map((key) => {
            const active = key === category
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                className="hig-pressable flex-1 border-0 bg-transparent px-2 py-1"
                style={{
                  borderRadius: 'var(--r-capsule)',
                  background: active ? 'var(--fill-secondary)' : 'transparent',
                  color: active ? 'var(--label)' : 'var(--label-secondary)',
                  cursor: 'default',
                }}
                onClick={() => setCategory(key)}
              >
                <Text variant="footnote">{t(`chat.emoji.${key}`)}</Text>
              </button>
            )
          })}
        </div>
        <div className="mt-2 grid grid-cols-10 gap-0.5" data-testid="emoji-grid">
          {EMOJI_CATEGORIES[category].map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="flex items-center justify-center rounded-[8px] border-0 bg-transparent"
              style={{ width: EMOJI_SIZE, height: EMOJI_SIZE, fontSize: 18, cursor: 'default' }}
              onClick={() => pick(emoji)}
              data-testid="emoji-item"
              aria-label={emoji}
            >
              {emoji}
            </button>
          ))}
        </div>
      </ComposerPopover>
    </>
  )
}
