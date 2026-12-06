import { memo } from 'react'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react'
import type { ProcessEdge } from '@shared/model'
import { EDGE_STYLE } from '../theme'

export interface TransitionEdgeData {
  edge: ProcessEdge
  dimmed?: boolean
  highlighted?: boolean
  [key: string]: unknown
}

export const TransitionEdge = memo(function TransitionEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data
}: EdgeProps) {
  const d = (data ?? {}) as TransitionEdgeData
  const edge = d.edge
  const kind = edge?.kind ?? 'success'
  const st = EDGE_STYLE[kind] ?? EDGE_STYLE.success

  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12
  })

  const stroke = selected ? '#38bdf8' : d.highlighted ? '#a78bfa' : st.color
  const opacity = d.dimmed ? 0.18 : 1
  const dashed = kind === 'otherwise' || kind === 'implicit' || kind === 'error'
  const labelText =
    edge?.label ||
    (kind === 'otherwise'
      ? 'otherwise'
      : kind === 'error'
        ? 'error'
        : edge?.condition
          ? edge.condition.length > 32
            ? edge.condition.slice(0, 31) + '…'
            : edge.condition
          : '')

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke,
          strokeWidth: selected || d.highlighted ? 2.4 : kind === 'implicit' ? 1.4 : 1.8,
          strokeDasharray: dashed ? (kind === 'implicit' ? '4 4' : '6 3') : undefined,
          opacity,
          transition: 'opacity 140ms ease, stroke 140ms ease'
        }}
      />
      {labelText && (
        <EdgeLabelRenderer>
          <div
            className={`bw-edge-label bw-edge-${kind} ${selected ? 'is-selected' : ''} ${d.dimmed ? 'is-dimmed' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`
            }}
            title={edge?.condition || labelText}
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})
