/**
 * 关于（HIG）：产品卡片（Logo / 简介 / 版本 / 构建时间 / 下载）+ 预览版说明与回到旧版的入口。
 */
import { Download } from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { APP_VERSION, BUILD_TIME } from '@/lib/version'
import { Glyph, Row, Section, SectionHeader } from '../../design'
import { SettingsColumn, useSettingsText } from '../SettingsFrame'

export function formatBuildTime(iso: string): string {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso
  return new Date(time).toISOString().replace('T', ' ').slice(0, 16)
}

/** 产品 Logo 占位：与登录卡片同款的渐变色块。 */
function LogoTile() {
  return <span className="hig-row-icon" style={{ background: 'linear-gradient(135deg, var(--sys-blue), var(--sys-indigo))', width: 44, height: 44, borderRadius: 11, fontSize: 20 }}>H</span>
}

export default function AboutSection() {
  const { t } = useI18n()
  const text = useSettingsText()
  const router = useRouter()
  return (
    <SettingsColumn>
      <Section>
        <Row leading={<LogoTile />} title="Huanvae Chat" subtitle={text.intro} chevron={false} />
        <Row title={t('shell.settings.version')} chevron={false} accessory={APP_VERSION} />
        <Row title={text.buildTime} chevron={false} accessory={formatBuildTime(BUILD_TIME)} />
        <Row title={t('shell.settings.downloads')} subtitle="Windows / macOS / Linux / Android" icon={<Glyph icon={Download} size={17} />} iconColor="var(--sys-blue)" onClick={() => router.push(ROUTES.downloads)} />
      </Section>
      <SectionHeader>{text.previewTitle}</SectionHeader>
      <Section>
        <Row title={text.previewTitle} subtitle={text.previewDesc} chevron={false} />
        <Row title={text.classicTitle} subtitle={text.classicDesc} onClick={() => router.push(ROUTES.app.settings)} />
      </Section>
    </SettingsColumn>
  )
}
