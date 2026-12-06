import {
  ArrowRightLeft,
  Box,
  Braces,
  Circle,
  Cloud,
  Coffee,
  Cog,
  Database,
  FileCode2,
  FileText,
  FolderUp,
  Globe,
  Inbox,
  Mail,
  MessagesSquare,
  OctagonAlert,
  Package,
  Play,
  Reply,
  ScrollText,
  Send,
  Square,
  Timer,
  Workflow,
  Zap,
  Repeat,
  RefreshCcw,
  ShieldAlert,
  Layers,
  GitFork,
  Radio,
  Split,
  type LucideIcon
} from 'lucide-react'
import type { ActivityCategory, GroupKind } from '@shared/model'

export const CATEGORY_STYLE: Record<ActivityCategory, { color: string; icon: LucideIcon; label: string }> = {
  start: { color: '#22c55e', icon: Play, label: 'Start' },
  end: { color: '#94a3b8', icon: Square, label: 'End' },
  starter: { color: '#f59e0b', icon: Zap, label: 'Process Starter' },
  callprocess: { color: '#a78bfa', icon: Workflow, label: 'Call Process' },
  invoke: { color: '#22d3ee', icon: Send, label: 'Invoke' },
  reply: { color: '#2dd4bf', icon: Reply, label: 'Reply' },
  receive: { color: '#4ade80', icon: Inbox, label: 'Receive' },
  throw: { color: '#f87171', icon: OctagonAlert, label: 'Throw' },
  empty: { color: '#64748b', icon: Circle, label: 'Empty' },
  log: { color: '#cbd5e1', icon: ScrollText, label: 'Log' },
  general: { color: '#a1a1aa', icon: Cog, label: 'General' },
  jdbc: { color: '#fb923c', icon: Database, label: 'JDBC' },
  http: { color: '#38bdf8', icon: Globe, label: 'HTTP' },
  rest: { color: '#06b6d4', icon: Cloud, label: 'REST' },
  soap: { color: '#60a5fa', icon: Package, label: 'SOAP' },
  jms: { color: '#f472b6', icon: MessagesSquare, label: 'JMS' },
  file: { color: '#facc15', icon: FileText, label: 'File' },
  xml: { color: '#a3e635', icon: FileCode2, label: 'XML' },
  json: { color: '#34d399', icon: Braces, label: 'JSON' },
  java: { color: '#fb7185', icon: Coffee, label: 'Java' },
  mail: { color: '#818cf8', icon: Mail, label: 'Mail' },
  ftp: { color: '#c084fc', icon: FolderUp, label: 'FTP' },
  timer: { color: '#fbbf24', icon: Timer, label: 'Timer' },
  assign: { color: '#7dd3fc', icon: ArrowRightLeft, label: 'Mapper' },
  other: { color: '#9ca3af', icon: Box, label: 'Activity' }
}

export const GROUP_STYLE: Record<GroupKind, { color: string; icon: LucideIcon; label: string }> = {
  scope: { color: '#94a3b8', icon: Layers, label: 'Group' },
  forEach: { color: '#60a5fa', icon: Repeat, label: 'Iterate' },
  while: { color: '#60a5fa', icon: RefreshCcw, label: 'While' },
  repeatUntil: { color: '#60a5fa', icon: RefreshCcw, label: 'Repeat Until' },
  pick: { color: '#2dd4bf', icon: GitFork, label: 'Pick' },
  onMessage: { color: '#2dd4bf', icon: Radio, label: 'Operation' },
  onEvent: { color: '#2dd4bf', icon: Radio, label: 'Event Handler' },
  onAlarm: { color: '#fbbf24', icon: Timer, label: 'On Alarm' },
  catch: { color: '#f87171', icon: ShieldAlert, label: 'Catch' },
  catchAll: { color: '#f87171', icon: ShieldAlert, label: 'Catch All' },
  compensation: { color: '#fbbf24', icon: RefreshCcw, label: 'Compensation' },
  eventHandlers: { color: '#2dd4bf', icon: Radio, label: 'Events' },
  if: { color: '#c084fc', icon: Split, label: 'If' }
}

export const EDGE_STYLE = {
  success: { color: '#64748b', label: 'Success' },
  condition: { color: '#fbbf24', label: 'Success with condition' },
  otherwise: { color: '#c084fc', label: 'Otherwise' },
  error: { color: '#f87171', label: 'Error' },
  implicit: { color: '#475569', label: 'Implicit' }
} as const

export const RESOURCE_ICON: Record<string, LucideIcon> = {
  jdbcResource: Database,
  httpConnResource: Globe,
  httpClientResource: Cloud,
  jmsConnResource: MessagesSquare,
  smtpResource: Mail,
  ftpConnResource: FolderUp
}

export const RESOURCE_COLOR: Record<string, string> = {
  jdbcResource: '#fb923c',
  httpConnResource: '#38bdf8',
  httpClientResource: '#06b6d4',
  jmsConnResource: '#f472b6',
  smtpResource: '#818cf8',
  ftpConnResource: '#c084fc'
}
