import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { ArrowUpRight, AlertTriangle, Zap, Database, Globe, ExternalLink } from 'lucide-react'
import type { ProcessNode } from '@shared/model'
import { CATEGORY_STYLE } from '../theme'
import { useStore } from '../store'

export interface ActivityNodeData {
  node: ProcessNode
  direction: 'RIGHT' | 'DOWN'
  dimmed?: boolean
  highlighted?: boolean
  [key: string]: unknown
}

function previewText(n: ProcessNode): string | null {
  if (n.subProcess) return n.subProcess
  if (n.partnerLink && n.operation) return `${n.partnerLink} · ${n.operation}`
  if (n.config?.sqlStatement) return n.config.sqlStatement.replace(/\s+/g, ' ').trim().slice(0, 46)
  if (n.config?.endpointUri) return n.config.endpointUri
  if (n.config?.destinationName || n.config?.destination) return n.config.destinationName || n.config.destination
  if (n.config?.fileName) return n.config.fileName
  if (n.config?.timeInterval) return `every ${n.config.timeInterval}`
  if (n.faultName) return n.faultName.split(':').pop() ?? n.faultName
  if (n.config?.role) return `role: ${n.config.role}`
  return null
}

export const ActivityNode = memo(function ActivityNode({ data, selected }: NodeProps) {
  const { node, direction, dimmed, highlighted } = data as ActivityNodeData
  const idx = useStore((s) => s.index)
  const navigate = useStore((s) => s.navigate)

  const cat = node.category ?? 'other'
  const st = CATEGORY_STYLE[cat] ?? CATEGORY_STYLE.other
  const Icon = st.icon
  const isMarker = cat === 'start' || cat === 'end'
  const isCall = cat === 'callprocess' && !!node.subProcess
  const targetExists = isCall && !!idx?.procs.has(node.subProcess!)
  const preview = previewText(node)

  const srcPos = direction === 'RIGHT' ? Position.Right : Position.Bottom
  const tgtPos = direction === 'RIGHT' ? Position.Left : Position.Top

  const openSubprocess = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (targetExists && node.subProcess) {
      navigate({ view: 'process', id: node.subProcess })
    }
  }

  if (isMarker) {
    return (
      <div
        className={`bw-marker ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''} ${highlighted ? 'is-hi' : ''}`}
        style={{ '--accent': st.color } as React.CSSProperties}
      >
        <Handle type="target" position={tgtPos} className="bw-handle" />
        <div className="bw-marker-icon">
          <Icon size={14} strokeWidth={2.2} />
        </div>
        <span className="bw-marker-name" title={node.name}>
          {node.name}
        </span>
        <Handle type="source" position={srcPos} className="bw-handle" />
      </div>
    )
  }

  return (
    <div
      className={`bw-node ${isCall ? 'is-call' : ''} ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''} ${highlighted ? 'is-hi' : ''}`}
      style={{ '--accent': st.color } as React.CSSProperties}
      onDoubleClick={isCall ? openSubprocess : undefined}
    >
      <Handle type="target" position={tgtPos} className="bw-handle" />
      <div className="bw-node-bar" />
      <div className="bw-node-body">
        <div className="bw-node-top">
          <div className="bw-node-icon">
            <Icon size={15} strokeWidth={2} />
          </div>
          <div className="bw-node-titles">
            <div className="bw-node-name" title={node.name}>
              {node.name}
            </div>
            <div className="bw-node-type">
              <span>{node.typeLabel || st.label}</span>
              {node.isStarter && (
                <span className="bw-pill bw-pill-amber" title="Process Starter">
                  <Zap size={10} /> Starter
                </span>
              )}
              {node.spawn && (
                <span className="bw-pill bw-pill-purple" title="Spawned asynchronously">
                  async
                </span>
              )}
            </div>
          </div>
          {isCall && targetExists && (
            <button
              className="bw-drill-btn"
              onClick={openSubprocess}
              title={`Open subprocess: ${node.subProcess}`}
            >
              <ArrowUpRight size={14} />
            </button>
          )}
          {isCall && !targetExists && (
            <span className="bw-warn-badge" title={`Unresolved subprocess: ${node.subProcess}`}>
              <AlertTriangle size={13} />
            </span>
          )}
        </div>

        {preview && (
          <div
            className={`bw-node-preview ${isCall ? (targetExists ? 'is-link' : 'is-broken') : ''}`}
            title={preview}
            onClick={isCall && targetExists ? openSubprocess : undefined}
          >
            {cat === 'jdbc' && <Database size={10} />}
            {(cat === 'http' || cat === 'rest') && <Globe size={10} />}
            {isCall && targetExists && <ExternalLink size={10} />}
            <span>{preview}</span>
          </div>
        )}
      </div>
      <Handle type="source" position={srcPos} className="bw-handle" />
    </div>
  )
})
