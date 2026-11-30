import { useParams } from 'react-router'
import { UiNotCoveredPage, UiShell } from '@/features/hig/framework'

export default function UiCatchAll() {
  const params = useParams()
  return (
    <UiShell>
      <UiNotCoveredPage path={params['*'] ?? ''} />
    </UiShell>
  )
}
