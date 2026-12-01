import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  FileUp,
  Lock,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import type { DocumentKind, VaultDocumentMeta } from '../../domain/schemas';
import {
  cardClass,
  secondaryBtnClass,
} from '../../shared/components/FormPrimitives';
import { triggerBlobDownload } from '../../shared/utils/files';
import { formatDateDisplay } from '../../shared/utils/format';

const KIND_FILTERS: ('all' | DocumentKind)[] = [
  'all',
  'vehicle_registration',
  'insurance_policy',
  'financing_contract',
  'warranty_certificate',
  'maintenance_invoice',
  'other',
];

export const DocumentsVaultView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    vault,
    updateState,
    ingestDocumentForActiveVehicle,
    showToast,
  } = useGarage();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | DocumentKind>('all');
  const [analyzing, setAnalyzing] = useState(false);

  const countryCode = state.settings.countryCode;

  const docs = useMemo(() => {
    if (!activeVehicle) return [];
    return state.vaultDocuments.filter((d) => {
      if (d.vehicleId !== activeVehicle.id) return false;
      if (filter === 'all') return true;
      return d.kind === filter;
    });
  }, [state.vaultDocuments, activeVehicle, filter]);

  if (!activeVehicle) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzing(true);
    try {
      await ingestDocumentForActiveVehicle(file);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDownload = async (doc: VaultDocumentMeta) => {
    try {
      const decrypted = await vault.getDocument(doc.id, doc.sha256);
      if (!decrypted) return;
      const copy = new Uint8Array(decrypted.bytes.byteLength);
      copy.set(decrypted.bytes);
      const blob = new Blob([copy.buffer], { type: decrypted.mimeType });
      triggerBlobDownload(blob, doc.originalFilename);
    } catch {
      showToast(t('app.errorTitle'));
    }
  };

  const handleDelete = async (doc: VaultDocumentMeta) => {
    await vault.deleteDocument(doc.id);
    await updateState((prev) => ({
      ...prev,
      vaultDocuments: prev.vaultDocuments.filter((d) => d.id !== doc.id),
    }));
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-emerald-400" />
          <h1 className="text-lg font-semibold tracking-tight">
            {t('vault.title')}
          </h1>
        </div>
        <p className="text-xs text-slate-400">{t('vault.subtitle')}</p>
      </header>

      {/* Upload dropzone */}
      <section className={cardClass}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,image/*"
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          disabled={analyzing}
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.02] px-4 py-7 text-center hover:border-[#3B82F6] hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <FileUp className="h-6 w-6 text-[#60A5FA]" />
          <span className="text-sm font-medium">
            {analyzing ? t('vault.analyzing') : t('vault.uploadCta')}
          </span>
          <span className="text-xs text-slate-400 max-w-md">
            {t('vault.uploadHint')}
          </span>
        </button>
      </section>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-1.5">
        {KIND_FILTERS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              filter === k
                ? 'bg-[#2563EB] text-white'
                : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
            }`}
          >
            {k === 'all' ? t('common.all') : t(`vault.kinds.${k}`)}
          </button>
        ))}
      </div>

      {/* Document list */}
      <section className={`${cardClass} space-y-2`}>
        {docs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            {t('vault.empty')}
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <FileText className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">
                      {doc.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">
                        {t(`vault.kinds.${doc.kind}`)}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          doc.extractionStatus === 'validated'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {t(`vault.status.${doc.extractionStatus}`)}
                      </span>
                      <span>{Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko</span>
                      <span>
                        {formatDateDisplay(doc.createdAt.slice(0, 10), countryCode)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(doc)}
                    className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('vault.download')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    aria-label={t('common.delete')}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
