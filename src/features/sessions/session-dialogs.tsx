import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { Input } from '@/components/ui/input'

export function T3LinkDialog({ hasLink, ...form }: FormDialogState & { hasLink: boolean }) {
  return <FormDialog title="T3 thread link" {...form}>
    <FormField label="Example thread URL">
      <Input data-initial-focus="" name="exampleLink" type="url" placeholder="https://app.t3.codes/threads/…" />
    </FormField>
    <p className="text-xs leading-relaxed text-muted-foreground">In T3 Code, copy a link to any thread on this machine and paste it here. GitDeck uses the environment from the link and the ID of each saved thread.</p>
    {hasLink && <p className="text-xs leading-relaxed text-muted-foreground">Leave the field empty and save to remove the saved link.</p>}
  </FormDialog>
}
