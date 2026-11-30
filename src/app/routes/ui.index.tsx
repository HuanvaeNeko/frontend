import { Navigate } from 'react-router'
import { UI_ROUTES } from '@/features/hig/framework'

export default function UiIndex() {
  return <Navigate to={UI_ROUTES.chat} replace />
}
