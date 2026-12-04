import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileUp,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import type { DocumentKind, VaultDocumentMeta } from '../../domain/schemas';
import {
  primaryBtnClass,
  secondaryBtnClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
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
    uploadSecurityError,
    clearUploadSecurityError,
    updateState,
    ingestDocumentForActiveVehicle,
    reanalyzeStoredDocument,
    showToast,
  } = useGarage();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | DocumentKind>('all');
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [pendingDeleteDoc, setPendingDeleteDoc] =
    useState<VaultDocumentMeta | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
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

  const handleConfirmDelete = async () => {
    if (!pendingDeleteDoc || isDeleting) return;
    setIsDeleting(true);
    try {
      await vault.deleteDocument(pendingDeleteDoc.id);
      await updateState((prev) => ({
        ...prev,
        vaultDocuments: prev.vaultDocuments.filter(
          (d) => d.id !== pendingDeleteDoc.id
        ),
      }));
      setPendingDeleteDoc(null);
      showToast(t('vault.deletedToast'));
    } finally {
      setIsDeleting(false);
    }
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

      {uploadSecurityError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-[4px] border border-rose-500/45 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-100"
        >
          <div className="flex items-start gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span className="leading-relaxed">{uploadSecurityError}</span>
          </div>
          <button
            type="button"
            onClick={clearUploadSecurityError}
            aria-label={t('common.close')}
            className="shrink-0 rounded-[4px] p-0.5 text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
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
                  onClick={() => setPendingDeleteDoc(doc)}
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

      {/* Permanent Document Deletion Confirmation Modal */}
      <Modal
        open={Boolean(pendingDeleteDoc)}
        title={t('vault.deleteConfirmTitle')}
        subtitle={pendingDeleteDoc?.originalFilename}
        onClose={() => {
          if (!isDeleting) setPendingDeleteDoc(null);
        }}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[6px] border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-100">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <p className="leading-relaxed">
              {t('vault.deleteConfirmText', {
                name: pendingDeleteDoc?.title ?? '',
              })}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setPendingDeleteDoc(null)}
              className={secondaryBtnClass}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[6px] bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('vault.deleteConfirmBtn')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
