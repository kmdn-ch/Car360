import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  preventBackdropClose?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Native mobile bottom-sheet modal with crisp 8px top radius and safe-area padding.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  preventBackdropClose = false,
  onClose,
  children,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (!preventBackdropClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[430px] max-h-[88dvh] overflow-y-auto rounded-t-[8px] border-t border-x border-white/[0.12] bg-[#0B0F17] text-[#F3F5F8] safe-bottom">
        <div className="sticky top-0 z-10 bg-[#0B0F17] pt-2.5 pb-3 px-4 border-b border-white/[0.08]">
          <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-white/20" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold tracking-tight">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="rounded-[4px] p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
};
