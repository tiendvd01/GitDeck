import { Check, CircleAlert, X } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button, IconButton } from '@/components/ui/button'

export type NoticeData = { message: string; error?: boolean; action?: { label: string; run: () => void } }

export function Notice({ notice, onDismiss }: { notice: NoticeData; onDismiss?: () => void }) {
  const Icon = notice.error ? CircleAlert : Check
  return <Alert className={onDismiss ? 'glass-float rounded-float border-transparent bg-transparent' : undefined}
    variant={notice.error ? 'destructive' : 'success'} role={notice.error ? 'alert' : 'status'}>
    <Icon size={15} className="shrink-0" aria-hidden="true" />
    <span className="min-w-0">{notice.message}</span>
    {notice.action && <Button size="sm" className="-my-1 ml-auto" onClick={() => { notice.action!.run(); onDismiss?.() }}>{notice.action.label}</Button>}
    {onDismiss && <IconButton size="icon-sm" className={notice.action ? '-my-1 -mr-1 text-inherit' : '-my-1 -mr-1 ml-auto text-inherit'} label="Dismiss" onClick={onDismiss}><X size={14} /></IconButton>}
  </Alert>
}
