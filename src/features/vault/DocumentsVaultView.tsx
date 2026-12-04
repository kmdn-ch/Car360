import React, { useMemo, useRef, useState } from 'react';
import { Download, FileUp, RefreshCw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import type { DocumentKind, VaultDocumentMeta } from '../../domain/schemas';
import { primaryBtnClass } from '../../shared/components/FormPrimitives';
import { triggerBlobDownload } from '../../shared/utils/files';
import { formatDateDisplay } from '../../shared/utils/format';
import { DOCUMENT_IMPORT_ACCEPT } from './documentIngestion';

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
    isAnalyzingDocument,
    analysisStage: globalAnalysisStage,
    updateState,
    ingestDocumentForActiveVehicle,
    reanalyzeStoredDocument,
    showToast,
  } = useGarage();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | DocumentKind>('all');
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const analyzing = isAnalyzingDocument;
  const analysisStage = globalAnalysisStage;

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

  const formatStageLabel = (stage: string | null): string => {
    if (!stage) return t('vault.analyzing');
    if (stage === 'pdf') return t('vault.stagePdf');
    if (stage.startsWith('ocr:')) {
      return t('vault.stageOcr', { step: stage.slice(4) });
    }
    if (stage === 'rules') return t('vault.stageRules');
    return t('vault.analyzing');
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await ingestDocumentForActiveVehicle(file);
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

  const handleReanalyze = async (doc: VaultDocumentMeta) => {
    setReanalyzingId(doc.id);
    try {
      const res = await reanalyzeStoredDocument(doc);
      if (!res || !res.envelope) {
        showToast(t('vault.analysisFailed'));
      }
    } finally {
      setReanalyzingId(null);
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
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept={DOCUMENT_IMPORT_ACCEPT}
        onChange={handleUpload}
        className="hidden"
      />
      <button
        type="button"
        disabled={analyzing}
        onClick={() => fileInputRef.current?.click()}
        className={`${primaryBtnClass} w-full`}
      >
        <FileUp className="h-4 w-4" />
        {analyzing ? formatStageLabel(analysisStage) : t('vault.uploadCta')}
      </button>

      {analyzing && (
        <div
          role="status"
          className="rounded-[4px] border border-[#2F6BFF]/35 bg-[#2F6BFF]/10 px-3 py-2 text-[11px] text-blue-200"
        >
          {t('vault.analysisLockedHint')}
        </div>
      )}

      {/* Filter Row */}
      <div className="flex flex-wrap gap-1.5">
        {KIND_FILTERS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              filter === k
                ? 'border-white bg-white text-[#05070B]'
                : 'border-white/[0.1] bg-[#0C1018] text-slate-400'
            }`}
          >
            {k === 'all' ? t('common.all') : t(`vault.kinds.${k}`)}
          </button>
        ))}
      </div>

      {/* Hairline List */}
      {docs.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
          {t('vault.empty')}
        </p>
      ) : (
        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between gap-2 py-3 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-100 truncate">
                  {doc.title}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span>{t(`vault.kinds.${doc.kind}`)}</span>
                  <span>·</span>
                  <span
                    className={
                      doc.extractionStatus === 'validated'
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }
                  >
                    {t(`vault.status.${doc.extractionStatus}`)}
                  </span>
                  <span>·</span>
                  <span>
                    {formatDateDisplay(doc.createdAt.slice(0, 10), countryCode)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={analyzing || reanalyzingId === doc.id}
                  onClick={() => void handleReanalyze(doc)}
                  aria-label={t('vault.reanalyze')}
                  className="rounded-[4px] border border-white/[0.1] p-1.5 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      reanalyzingId === doc.id ? 'animate-spin' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(doc)}
                  aria-label={t('vault.download')}
                  className="rounded-[4px] border border-white/[0.1] p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => handleDelete(doc)}
                  aria-label={t('common.delete')}
                  className="rounded-[4px] p-1.5 text-slate-500 hover:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
