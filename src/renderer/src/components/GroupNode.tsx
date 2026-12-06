import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { ProcessNode } from '@shared/model'
import { GROUP_STYLE } from '../theme'

export interface GroupNodeData {
  node: ProcessNode
  direction: 'RIGHT' | 'DOWN'
  [key: string]: unknown
}

export const GroupNode = memo(function GroupNode({ data, selected }: NodeProps) {
  const { node, direction } = data as GroupNodeData
  const kind = node.groupKind ?? 'scope'
  const st = GROUP_STYLE[kind] ?? GROUP_STYLE.scope
  const Icon = st.icon
  const srcPos = direction === 'RIGHT' ? Position.Right : Position.Bottom
  const tgtPos = direction === 'RIGHT' ? Position.Left : Position.Top

  return (
    <div
      className={`bw-group ${node.faultHandler ? 'is-fault' : ''} ${selected ? 'is-selected' : ''}`}
      style={{ '--g-accent': st.color } as React.CSSProperties}
    >
      <Handle type="target" position={tgtPos} className="bw-handle bw-handle-quiet" />
      <div className="bw-group-header">
        <span className="bw-group-badge">
          <Icon size={12} />
          {st.label}
        </span>
        <span className="bw-group-name" title={node.name}>
          {node.name}
        </span>
        {node.groupDetail && (
          <span className="bw-group-detail" title={node.groupDetail}>
            {node.groupDetail}
          </span>
        )}
      </div>
      <Handle type="source" position={srcPos} className="bw-handle bw-handle-quiet" />
    </div>
  )
})
