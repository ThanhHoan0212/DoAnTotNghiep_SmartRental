import { CircleAlert, CircleCheck, CreditCard, Info, TriangleAlert } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AppDialogContext } from '../context/appDialogContext';
import type { DialogOptions, TextDialogOptions } from '../context/appDialogContext';
import './AppDialog.css';

const toneIcons = {
  info: Info,
  payment: CreditCard,
  danger: TriangleAlert,
  error: CircleAlert,
  success: CircleCheck,
};

type DialogContent =
  | { kind: 'confirm' | 'notice'; options: DialogOptions }
  | { kind: 'text'; options: TextDialogOptions };

type DialogRequest = DialogContent & {
  id: number;
  resolve: (answer: string | null) => void;
};

function AppDialog({ request, onAnswer }: {
  request: DialogRequest;
  onAnswer: (answer: string | null) => void;
}) {
  const element = useRef<HTMLDialogElement>(null);
  const initialFocus = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const detailId = useId();
  const fieldId = useId();
  const { title, message, detail, tone = 'info' } = request.options;
  const Icon = toneIcons[tone];
  const isNotice = request.kind === 'notice';

  useLayoutEffect(() => {
    const dialog = element.current;
    dialog?.showModal();
    (field.current ?? initialFocus.current)?.focus();
    return () => dialog?.close();
  }, []);

  function dismiss(answer: string | null) {
    element.current?.close();
    onAnswer(answer);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    dismiss(field.current?.value ?? '');
  }

  return (
    <dialog
      ref={element}
      className="app-dialog"
      data-tone={tone}
      role={tone === 'error' || tone === 'danger' ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={headingId}
      aria-describedby={detail ? `${descriptionId} ${detailId}` : descriptionId}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation();
      }}
      onCancel={event => {
        event.preventDefault();
        dismiss(null);
      }}
    >
      <form onSubmit={submit}>
        <div className="app-dialog-content">
          <span className="app-dialog-icon" aria-hidden="true"><Icon size={23} /></span>
          <h2 id={headingId}>{title}</h2>
          <p id={descriptionId}>{message}</p>
          {detail && (
            <div className="app-dialog-detail" id={detailId}>
              <span>{detail.label}</span>
              <strong>{detail.value}</strong>
            </div>
          )}
          {request.kind === 'text' && (
            <div className="app-dialog-field">
              <label htmlFor={fieldId}>{request.options.inputLabel}</label>
              <textarea id={fieldId} ref={field} rows={3} placeholder={request.options.placeholder} />
            </div>
          )}
        </div>
        <div className="app-dialog-actions">
          {!isNotice && (
            <button ref={initialFocus} type="button" className="app-dialog-secondary" onClick={() => dismiss(null)}>
              {request.options.cancelLabel ?? 'Quay lại'}
            </button>
          )}
          <button ref={isNotice ? initialFocus : undefined} type="submit" className="app-dialog-primary">
            {request.options.confirmLabel ?? (isNotice ? 'Đóng' : 'Xác nhận')}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function AppDialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const nextId = useRef(0);
  const actions = useMemo(() => {
    function open(content: DialogContent) {
      return new Promise<string | null>(resolve => {
        const request = { ...content, id: nextId.current++, resolve };
        setQueue(current => [...current, request]);
      });
    }

    return {
      confirmAction: async (options: DialogOptions) => (await open({ kind: 'confirm', options })) !== null,
      requestText: (options: TextDialogOptions) => open({ kind: 'text', options }),
      showNotice: async (options: DialogOptions) => { await open({ kind: 'notice', options }); },
    };
  }, []);
  const request = queue[0];

  return (
    <AppDialogContext.Provider value={actions}>
      {children}
      {request && <AppDialog key={request.id} request={request} onAnswer={answer => {
        setQueue(current => current.filter(item => item.id !== request.id));
        request.resolve(answer);
      }} />}
    </AppDialogContext.Provider>
  );
}
