import { UiEmptyPane } from '../framework'

/** 占位：真正的会话列表由后续提交补上。 */
export function ConversationListPane({ selectedId: _selectedId }: { selectedId: string | null }) {
  return (
    <div className="hig-sidebar-list">
      <UiEmptyPane title="会话列表" />
    </div>
  )
}
