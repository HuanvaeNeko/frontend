import { SegmentedControl, Text } from '@/features/hig/design'
import { MIRRORS, type Mirror, mirrorById } from '@/lib/releases/mirrors'
import { useId } from 'react'
import type { Translate } from './CopyButton'

interface MirrorToggleProps {
  value: Mirror
  onChange: (mirror: Mirror) => void
  t: Translate
}

/** 下载源切换：可见标签 + HIG 分段控件 + 下面一行提示。默认值和持久化都在 DownloadsPage 里管。 */
export function MirrorToggle({ value, onChange, t }: MirrorToggleProps) {
  const labelId = useId()
  const label = t('downloads.mirror.label')
  return (
    <div className="dl-mirror">
      <span className="dl-mirror-label" id={labelId}>
        {label}
      </span>
      <SegmentedControl<Mirror['id']>
        className="dl-mirror-control"
        label={label}
        value={value.id}
        onChange={(id) => onChange(mirrorById(id))}
        options={MIRRORS.map((mirror) => ({
          value: mirror.id,
          label:
            mirror.id === 'direct'
              ? t('downloads.mirror.direct')
              : t('downloads.mirror.accelerated', { host: mirror.host }),
        }))}
      />
      <Text as="p" variant="footnote" tone="secondary" className="dl-mirror-hint">
        {t('downloads.mirror.hint')}
      </Text>
    </div>
  )
}
