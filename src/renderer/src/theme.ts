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
  end: { color: '#71717a', icon: Square, label: 'End' },
  starter: { color: '#f59e0b', icon: Zap, label: 'Starter' },
  callprocess: { color: '#14b8a6', icon: Workflow, label: 'Call Process' },
  invoke: { color: '#0ea5e9', icon: Send, label: 'Invoke' },
  reply: { color: '#10b981', icon: Reply, label: 'Reply' },
  receive: { color: '#22c55e', icon: Inbox, label: 'Receive' },
  throw: { color: '#ef4444', icon: OctagonAlert, label: 'Throw' },
  empty: { color: '#71717a', icon: Circle, label: 'Empty' },
  log: { color: '#a1a1aa', icon: ScrollText, label: 'Log' },
  general: { color: '#a1a1aa', icon: Cog, label: 'General' },
  jdbc: { color: '#f97316', icon: Database, label: 'JDBC' },
  http: { color: '#0ea5e9', icon: Globe, label: 'HTTP' },
  rest: { color: '#06b6d4', icon: Cloud, label: 'REST' },
  soap: { color: '#3b82f6', icon: Package, label: 'SOAP' },
  jms: { color: '#ec4899', icon: MessagesSquare, label: 'JMS' },
  file: { color: '#eab308', icon: FileText, label: 'File' },
  xml: { color: '#84cc16', icon: FileCode2, label: 'XML' },
  json: { color: '#10b981', icon: Braces, label: 'JSON' },
  java: { color: '#f43f5e', icon: Coffee, label: 'Java' },
  mail: { color: '#6366f1', icon: Mail, label: 'Mail' },
  ftp: { color: '#d946ef', icon: FolderUp, label: 'FTP' },
  timer: { color: '#f59e0b', icon: Timer, label: 'Timer' },
  assign: { color: '#38bdf8', icon: ArrowRightLeft, label: 'Mapper' },
  other: { color: '#71717a', icon: Box, label: 'Activity' }
}

export const GROUP_STYLE: Record<GroupKind, { color: string; icon: LucideIcon; label: string }> = {
  scope: { color: '#71717a', icon: Layers, label: 'Group' },
  forEach: { color: '#38bdf8', icon: Repeat, label: 'Iterate' },
  while: { color: '#38bdf8', icon: RefreshCcw, label: 'While' },
  repeatUntil: { color: '#38bdf8', icon: RefreshCcw, label: 'Repeat Until' },
  pick: { color: '#14b8a6', icon: GitFork, label: 'Pick' },
  onMessage: { color: '#14b8a6', icon: Radio, label: 'Operation' },
  onEvent: { color: '#14b8a6', icon: Radio, label: 'Event' },
  onAlarm: { color: '#f59e0b', icon: Timer, label: 'On Alarm' },
  catch: { color: '#ef4444', icon: ShieldAlert, label: 'Catch' },
  catchAll: { color: '#ef4444', icon: ShieldAlert, label: 'Catch All' },
  compensation: { color: '#f59e0b', icon: RefreshCcw, label: 'Compensation' },
  eventHandlers: { color: '#14b8a6', icon: Radio, label: 'Events' },
  if: { color: '#f59e0b', icon: Split, label: 'If' }
}

export const EDGE_STYLE = {
  success: { color: '#52525b', label: 'Success' },
  condition: { color: '#f59e0b', label: 'Condition' },
  otherwise: { color: '#14b8a6', label: 'Otherwise' },
  error: { color: '#ef4444', label: 'Error' },
  implicit: { color: '#3f3f46', label: 'Implicit' }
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
