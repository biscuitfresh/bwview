import { useEffect, useMemo, useRef, useState } from 'react'
import { Database, Search, Workflow, Zap, Box } from 'lucide-react'
import { useStore } from '../store'

interface Item {
  id: string
  kind: 'process' | 'activity' | 'resource'
  title: string
  sub: string
  run: () => void
}

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen)
  const setOpen = useStore((s) => s.setPalette)
  const ws = useStore((s) => s.workspace)
  const navigate = useStore((s) => s.navigate)
  const select = useStore((s) => s.select)

  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const items = useMemo<Item[]>(() => {
    if (!ws) return []
    const q = query.trim().toLowerCase()
    const out: Item[] = []

    for (const p of ws.processes) {
      if (!q || p.id.toLowerCase().includes(q) || p.starter.label.toLowerCase().includes(q)) {
        out.push({
          id: `p:${p.id}`,
          kind: 'process',
          title: p.name,
          sub: `${p.id} · ${p.starter.label}`,
          run: () => navigate({ view: 'process', id: p.id })
        })
      }
      if (q.length >= 2) {
        for (const n of p.nodes) {
          if (n.type !== 'activity') continue
          const hay = `${n.name} ${n.typeLabel ?? ''} ${n.subProcess ?? ''} ${n.config?.sqlStatement ?? ''} ${n.config?.endpointUri ?? ''}`.toLowerCase()
          if (hay.includes(q)) {
            out.push({
              id: `a:${p.id}:${n.id}`,
              kind: 'activity',
              title: n.name,
              sub: `${n.typeLabel ?? 'Activity'} in ${p.name}`,
              run: () => navigate({ view: 'process', id: p.id, focusNode: n.id })
            })
          }
        }
      }
    }

    for (const r of ws.resources) {
      if (!q || r.id.toLowerCase().includes(q) || r.label.toLowerCase().includes(q)) {
        out.push({
          id: `r:${r.id}`,
          kind: 'resource',
          title: r.name,
          sub: `${r.label} · ${r.id}`,
          run: () => select({ kind: 'resource', id: r.id })
        })
      }
    }
    return out.slice(0, 40)
  }, [ws, query, navigate, select])

  if (!open) return null

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, Math.max(items.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault()
      items[active].run()
      setOpen(false)
    }
  }

  return (
    <div className="bw-palette-backdrop" onClick={() => setOpen(false)}>
      <div className="bw-palette" onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="bw-palette-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Search processes, activities, SQL, endpoints, shared resources…"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="bw-palette-list">
          {items.length === 0 ? (
            <div className="bw-empty-sm">No matching items.</div>
          ) : (
            items.map((it, i) => (
              <button
                key={it.id}
                className={`bw-palette-item ${i === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  it.run()
                  setOpen(false)
                }}
              >
                <span className="bw-palette-icon">
                  {it.kind === 'process' ? (
                    <Workflow size={14} />
                  ) : it.kind === 'resource' ? (
                    <Database size={14} />
                  ) : it.sub.includes('Starter') ? (
                    <Zap size={14} />
                  ) : (
                    <Box size={14} />
                  )}
                </span>
                <span className="bw-palette-text">
                  <span className="bw-palette-title">{it.title}</span>
                  <span className="bw-palette-sub">{it.sub}</span>
                </span>
                <span className="bw-palette-kind">{it.kind}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
