import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { attachDialogFallbacks, closeTopLayerDialog } from '../lib/modernUi';

export default function ModernDialog({ open, onClose, title, subtitle, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const detach = attachDialogFallbacks(dialog);
    const handleClose = () => onClose?.();
    dialog.addEventListener('close', handleClose);
    return () => {
      detach();
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      closeTopLayerDialog(dialog);
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      className="modern-dialog max-h-[90dvh] overflow-y-auto overscroll-contain"
      aria-labelledby={titleId}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id={titleId} className="font-display text-xl font-extrabold tracking-tight text-white">
              {title}
            </h2>
            {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => closeTopLayerDialog(dialogRef.current)}
            aria-label="Close dialog"
            className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
