// Crisp 24x24 stroke SVG icons (zero external icon library)
const PATHS = {
  workflow: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h4a2 2 0 0 1 2 2v7"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>',
  network: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-3a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/>',
  box: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  upright: '<path d="M7 17 17 7M8 7h9v9"/>',
  upleft: '<path d="M17 17 7 7M16 7H7v9"/>',
  panelL: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelR: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  code: '<path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
  fit: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5z"/><path d="M12 8v4M12 16h.01"/>'
}

export function icon(name, size = 14, cls = '') {
  const d = PATHS[name] || PATHS.box
  return `<svg class="bw-svg ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
}

export const CATEGORY_STYLE = {
  start: { color: '#22c55e', icon: 'play', label: 'Start' },
  end: { color: '#71717a', icon: 'square', label: 'End' },
  starter: { color: '#f59e0b', icon: 'zap', label: 'Starter' },
  callprocess: { color: '#14b8a6', icon: 'workflow', label: 'Call Process' },
  invoke: { color: '#0ea5e9', icon: 'globe', label: 'Invoke' },
  reply: { color: '#10b981', icon: 'right', label: 'Reply' },
  receive: { color: '#22c55e', icon: 'msg', label: 'Receive' },
  throw: { color: '#ef4444', icon: 'alert', label: 'Throw' },
  empty: { color: '#71717a', icon: 'square', label: 'Empty' },
  log: { color: '#a1a1aa', icon: 'file', label: 'Log' },
  general: { color: '#a1a1aa', icon: 'box', label: 'General' },
  jdbc: { color: '#f97316', icon: 'db', label: 'JDBC' },
  http: { color: '#0ea5e9', icon: 'globe', label: 'HTTP' },
  rest: { color: '#06b6d4', icon: 'globe', label: 'REST' },
  soap: { color: '#3b82f6', icon: 'box', label: 'SOAP' },
  jms: { color: '#ec4899', icon: 'msg', label: 'JMS' },
  file: { color: '#eab308', icon: 'file', label: 'File' },
  xml: { color: '#84cc16', icon: 'code', label: 'XML' },
  json: { color: '#10b981', icon: 'code', label: 'JSON' },
  java: { color: '#f43f5e', icon: 'code', label: 'Java' },
  mail: { color: '#6366f1', icon: 'msg', label: 'Mail' },
  ftp: { color: '#d946ef', icon: 'folder', label: 'FTP' },
  timer: { color: '#f59e0b', icon: 'clock', label: 'Timer' },
  assign: { color: '#38bdf8', icon: 'code', label: 'Mapper' },
  other: { color: '#71717a', icon: 'box', label: 'Activity' }
}

export const GROUP_STYLE = {
  scope: { color: '#71717a', icon: 'layers', label: 'Group' },
  forEach: { color: '#38bdf8', icon: 'repeat', label: 'Iterate' },
  while: { color: '#38bdf8', icon: 'repeat', label: 'While' },
  repeatUntil: { color: '#38bdf8', icon: 'repeat', label: 'Repeat' },
  pick: { color: '#14b8a6', icon: 'network', label: 'Pick' },
  onMessage: { color: '#14b8a6', icon: 'globe', label: 'Operation' },
  onEvent: { color: '#14b8a6', icon: 'zap', label: 'Event' },
  onAlarm: { color: '#f59e0b', icon: 'clock', label: 'On Alarm' },
  catch: { color: '#ef4444', icon: 'shield', label: 'Catch' },
  catchAll: { color: '#ef4444', icon: 'shield', label: 'Catch All' },
  if: { color: '#f59e0b', icon: 'network', label: 'If' }
}

export const EDGE_STYLE = {
  success: { color: '#52525b', label: 'Success' },
  condition: { color: '#f59e0b', label: 'Condition' },
  otherwise: { color: '#14b8a6', label: 'Otherwise' },
  error: { color: '#ef4444', label: 'Error' },
  implicit: { color: '#3f3f46', label: 'Implicit' }
}

export const MODULE_COLORS = ['#14b8a6', '#f59e0b', '#38bdf8', '#fb7185', '#a3e635', '#fb923c']
