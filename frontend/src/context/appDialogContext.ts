import { createContext, useContext } from 'react';

export type DialogTone = 'info' | 'payment' | 'danger' | 'error' | 'success';

export interface DialogOptions {
  title: string;
  message: string;
  tone?: DialogTone;
  confirmLabel?: string;
  cancelLabel?: string;
  detail?: { label: string; value: string };
}

export interface TextDialogOptions extends DialogOptions {
  inputLabel: string;
  placeholder?: string;
}

interface AppDialogActions {
  confirmAction: (options: DialogOptions) => Promise<boolean>;
  requestText: (options: TextDialogOptions) => Promise<string | null>;
  showNotice: (options: DialogOptions) => Promise<void>;
}

export const AppDialogContext = createContext<AppDialogActions | null>(null);

export function useAppDialog() {
  const actions = useContext(AppDialogContext);
  if (!actions) throw new Error('useAppDialog requires AppDialogProvider');
  return actions;
}
