'use client';

import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/use-app-store';
import { FullScreenModal, ModalContent, ModalDescription, ModalTitle } from '@/components/ui/full-screen-modal';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { todayKey } from '@/lib/format';
import type { Task } from '@/types';

export function CompletionSheet() {
  const task = useAppStore((s) => s.completionTaskId ? s.tasks[s.completionTaskId] : undefined);
  const close = useAppStore((s) => s.closeCompletion);
  return <FullScreenModal open={!!task} onOpenChange={(open) => { if (!open) close(); }}><ModalContent variant="overlay">{task && <ResultFields key={task.id} task={task} />}</ModalContent></FullScreenModal>;
}

export function CompletionNoteCard() {
  const completion = useAppStore((s) => s.completionNote);
  const title = useAppStore((s) => completion ? s.tasks[completion.taskId]?.title : undefined);
  if (!completion || !title) return null;

  return (
    <CompletionNoteForm
      key={`${completion.taskId}:${completion.at}`}
      taskId={completion.taskId}
      dateKey={completion.dateKey}
      title={title}
    />
  );
}

function CompletionNoteForm({ taskId, dateKey, title }: { taskId: string; dateKey: string; title: string }) {
  const [text, setText] = useState('');
  const dismiss = useAppStore((s) => s.dismissCompletionNote);

  return (
    <div className="pointer-events-auto order-2 mx-auto w-full max-w-md px-3 pb-3">
      <form
        className="rounded-xl border bg-card px-3 py-2 shadow-lg"
        data-testid="completion-note"
        onSubmit={(event) => {
          event.preventDefault();
          const note = text.trim();
          const store = useAppStore.getState();
          if (!note || store.completionNote?.taskId !== taskId || !store.tasks[taskId]) return;
          store.addNote({ taskId, dateKey, taskDateKey: dateKey, text: note });
          dismiss();
          toast.success('Note saved');
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-medium" role="status">Completed · {title}</p>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss completion note"
            className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="flex items-end gap-2">
          <Textarea
            aria-label="Add a note to the completed task"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Add a note"
            rows={1}
            className="max-h-24 min-h-10 min-w-0 flex-1 resize-none"
            data-testid="completion-note-text"
          />
          <button type="submit" disabled={!text.trim()} className="min-h-10 shrink-0 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-40" data-testid="completion-note-save">
            Save note
          </button>
        </div>
      </form>
    </div>
  );
}

function ResultFields({ task }: { task: Task }) {
  const close = useAppStore((s) => s.closeCompletion);
  const [result, setResult] = useState('');
  const [status, setStatus] = useState<'achieved' | 'partial' | 'changed'>('achieved');
  const saving = useRef(false);
  const save = () => {
    if (saving.current) return;
    saving.current = true;
    const store = useAppStore.getState();
    const note = result.trim();
    const timer = store.activeTimer?.taskId === task.id ? store.activeTimer : null;
    const dateKey = (timer ? store.logs[timer.logId]?.dateKey : null) ?? todayKey();
    store.updateTask(task.id, {
      actualOutcome: note || (status === 'achieved' ? task.outcome || task.title : null),
      outcomeStatus: status,
    });
    if (status === 'achieved') {
      const completed = timer ? store.stopTimer() : store.markCompleteToday(task.id);
      if (!completed) {
        close();
        return;
      }
      toast.success('Well done! Your work is saved.');
    } else {
      if (timer) store.continueLater();
      toast.success('Your progress is saved. You can come back to it.');
    }
    if (note) store.addNote({ taskId: task.id, text: note, dateKey, taskDateKey: dateKey });
    close();
  };
  return <div className="space-y-4 overflow-y-auto p-5">
    <div className="flex items-center justify-between gap-3"><ModalTitle>What did you finish?</ModalTitle><button onClick={close} aria-label="Close" className="grid size-11 place-items-center"><X className="size-5" /></button></div>
    <ModalDescription>{task.title}</ModalDescription>
    {task.outcome && <div className="rounded-xl bg-muted p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Your goal</p>{task.outcome}</div>}
    <fieldset className="space-y-1"><legend className="mb-2 text-sm font-medium">How did it go?</legend>{([['achieved', 'I finished it'], ['partial', 'I did some of it'], ['changed', 'I did something different']] as const).map(([value, label]) => <label key={value} className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="result-status" checked={status === value} onChange={() => setStatus(value)} className="size-4 accent-primary" />{label}</label>)}</fieldset>
    <div className="grid gap-2"><Label htmlFor="actual-result">Add a note (optional)</Label><Textarea id="actual-result" value={result} onChange={(e) => setResult(e.target.value)} rows={3} /></div>
    <button onClick={save} className="min-h-12 w-full rounded-xl bg-primary px-4 font-semibold text-primary-foreground">{status === 'achieved' ? 'Done' : 'Save for next time'}</button>
  </div>;
}
