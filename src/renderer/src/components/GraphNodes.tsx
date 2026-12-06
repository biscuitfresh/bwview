import { memo } from 'react'
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position, type EdgeProps, type NodeProps } from '@xyflow/react'
import { AlertTriangle, ArrowUpRight, Box, Layers, Workflow, Zap, Globe, Database } from 'lucide-react'
import type { BwModule, CallEdge, ProcessDef, SharedResource } from '@shared/model'
import { RESOURCE_COLOR, RESOURCE_ICON } from '../theme'
import { useStore } from '../store'

export const ModuleGroupNode = memo(function ModuleGroupNode({ data }: NodeProps) {
  const { module: mod, color } = data as { module: BwModule; color: string }
  return (
    <div className="bw-mod-group" style={{ '--m-accent': color } as React.CSSProperties}>
      <div className="bw-mod-group-header">
        <span className="bw-mod-dot" />
        <Layers size={13} />
        <span className="bw-mod-name">{mod.name}</span>
        <span className={`bw-pill ${mod.kind === 'shared' ? 'bw-pill-teal' : 'bw-pill-blue'}`}>
          {mod.kind === 'shared' ? 'Shared Module' : 'App Module'}
        </span>
        <span className="bw-mod-count">{mod.processIds.length} processes</span>
      </div>
    </div>
  )
})

export const ProcessGraphNode = memo(function ProcessGraphNode({ data, selected }: NodeProps) {
  const { procId, proc, isFocus, isUnused, callersCount, calleesCount, moduleColor, showEntryPoints } = data as {
    procId: string
    proc?: ProcessDef
    isFocus: boolean
    isUnused: boolean
    callersCount: number
    calleesCount: number
    moduleColor: string
    showEntryPoints: boolean
  }
  const navigate = useStore((s) => s.navigate)

  const openProc = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (proc) navigate({ view: 'process', id: proc.id })
  }

  if (!proc) {
    return (
      <div className={`bw-gproc is-missing ${selected ? 'is-selected' : ''}`}>
        <Handle type="target" position={Position.Left} className="bw-handle" />
        <div className="bw-gproc-top">
          <AlertTriangle size={15} className="text-red" />
          <div className="bw-gproc-titles">
            <div className="bw-gproc-name">{procId.split('.').pop()}</div>
            <div className="bw-gproc-pkg">Unresolved · {procId}</div>
          </div>
        </div>
        <Handle type="source" position={Position.Right} className="bw-handle" />
      </div>
    )
  }

  const isEntry = proc.starter.kind === 'service' || proc.starter.kind === 'event'

  return (
    <div
      className={`bw-gproc ${isFocus ? 'is-focus' : ''} ${selected ? 'is-selected' : ''} ${isEntry && showEntryPoints ? 'is-entry' : ''}`}
      style={{ '--p-accent': moduleColor } as React.CSSProperties}
      onDoubleClick={openProc}
    >
      <Handle type="target" position={Position.Left} className="bw-handle" />
      <div className="bw-gproc-bar" />
      <div className="bw-gproc-body">
        <div className="bw-gproc-top">
          <div className="bw-gproc-icon">
            {proc.starter.kind === 'service' ? (
              <Globe size={14} />
            ) : proc.starter.kind === 'event' ? (
              <Zap size={14} />
            ) : (
              <Workflow size={14} />
            )}
          </div>
          <div className="bw-gproc-titles">
            <div className="bw-gproc-name" title={proc.id}>
              {proc.name}
            </div>
            <div className="bw-gproc-pkg" title={proc.pkg}>
              {proc.pkg || proc.moduleId}
            </div>
          </div>
          <button className="bw-drill-btn" onClick={openProc} title="Open process diagram">
            <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="bw-gproc-meta">
          {showEntryPoints && isEntry && (
            <span className="bw-pill bw-pill-amber" title={proc.starter.detail}>
              {proc.starter.label}
            </span>
          )}
          {isUnused && <span className="bw-pill bw-pill-dim">unused</span>}
          <span className="bw-gproc-stat">{proc.activityCount} act</span>
          <span className="bw-gproc-stat">
            ←{callersCount} · →{calleesCount}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="bw-handle" />
    </div>
  )
})

export const ResourceGraphNode = memo(function ResourceGraphNode({ data, selected }: NodeProps) {
  const { resource, usersCount } = data as { resource: SharedResource; usersCount: number }
  const Icon = RESOURCE_ICON[resource.kind] ?? Database ?? Box
  const color = RESOURCE_COLOR[resource.kind] ?? '#94a3b8'
  return (
    <div
      className={`bw-gres ${selected ? 'is-selected' : ''}`}
      style={{ '--r-accent': color } as React.CSSProperties}
    >
      <Handle type="target" position={Position.Left} className="bw-handle" />
      <div className="bw-gres-icon">
        <Icon size={14} />
      </div>
      <div className="bw-gres-titles">
        <div className="bw-gres-name" title={resource.id}>
          {resource.name}
        </div>
        <div className="bw-gres-sub">
          {resource.label} · {usersCount} proc
        </div>
      </div>
    </div>
  )
})

export const CallGraphEdge = memo(function CallGraphEdge({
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
  const call = (data as { call?: CallEdge })?.call
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition
  })
  const broken = call && !call.resolved
  const spawn = call?.spawn
  const stroke = selected ? '#38bdf8' : broken ? '#f87171' : spawn ? '#c084fc' : '#818cf8'

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke,
          strokeWidth: selected ? 2.6 : 2,
          strokeDasharray: broken || spawn ? '6 4' : undefined
        }}
      />
      {(spawn || (call && call.count > 1) || broken) && (
        <EdgeLabelRenderer>
          <div
            className={`bw-edge-label ${broken ? 'bw-edge-error' : spawn ? 'bw-edge-otherwise' : 'bw-edge-success'}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {broken ? 'missing' : [spawn ? 'async' : '', call && call.count > 1 ? `×${call.count}` : ''].filter(Boolean).join(' ')}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})

export const ResourceEdge = memo(function ResourceEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition
}: EdgeProps) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  return <BaseEdge id={id} path={path} style={{ stroke: '#475569', strokeWidth: 1.4, strokeDasharray: '3 4' }} />
})
