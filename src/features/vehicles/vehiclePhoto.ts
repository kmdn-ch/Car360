import { useCallback, useEffect, useState } from 'react';
import { useGarage } from '../../app/GarageProvider';
import type { Vehicle } from '../../domain/schemas';
import { validateUploadedFileSecurity } from '../../intelligence';
import { readFileAsBytes } from '../../shared/utils/files';
import { createId } from '../../shared/utils/format';

export const VEHICLE_PHOTO_ACCEPT = '.jpg,.jpeg,.png,image/jpeg,image/png';
export const MAX_VEHICLE_PHOTO_BYTES = 10 * 1024 * 1024;

export type AllowedVehiclePhotoMime = 'image/jpeg' | 'image/png';

export function detectAllowedVehiclePhotoMime(
  file: File
): AllowedVehiclePhotoMime | null {
  const mime = file.type.toLowerCase().trim();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/png') return 'image/png';

  const name = file.name.toLowerCase().trim();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  return null;
}

export function useVehiclePhotoUrl(
  photoDocId: string | undefined
): string | null {
  const { vault } = useGarage();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!photoDocId) {
      setUrl(null);
      return;
    }

    void vault
      .getDocument(photoDocId)
      .then((doc) => {
        if (cancelled) return;
        if (!doc) {
          setUrl(null);
          return;
        }
        const safeBytes = new Uint8Array(doc.bytes.byteLength);
        safeBytes.set(doc.bytes);
        const blob = new Blob([safeBytes.buffer], { type: doc.mimeType });
        if (typeof URL.createObjectURL === 'function') {
          createdUrl = URL.createObjectURL(blob);
          setUrl(createdUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });

    return () => {
      cancelled = true;
      if (createdUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [photoDocId, vault]);

  return url;
}

export type PhotoUploadResult =
  | { ok: true; photoDocId: string }
  | { ok: false; reason: 'invalid_type' | 'too_large' | 'read_error' };

export function useVehiclePhotoActions() {
  const { vault, updateState } = useGarage();

  const uploadVehiclePhoto = useCallback(
    async (vehicle: Vehicle, file: File): Promise<PhotoUploadResult> => {
      const mimeType = detectAllowedVehiclePhotoMime(file);
      if (!mimeType) {
        return { ok: false, reason: 'invalid_type' };
      }
      if (file.size > MAX_VEHICLE_PHOTO_BYTES) {
        return { ok: false, reason: 'too_large' };
      }

      try {
        const bytes = await readFileAsBytes(file);
        const security = validateUploadedFileSecurity({
          filename: file.name,
          mimeType,
          bytes,
          maxBytes: MAX_VEHICLE_PHOTO_BYTES,
          allowPdf: false,
          allowText: false,
          allowImages: true,
        });
        if (!security.safe) {
          return {
            ok: false,
            reason:
              security.reasonCode === 'file_too_large'
                ? 'too_large'
                : 'invalid_type',
          };
        }
        const newPhotoId = createId('vphoto');
        await vault.putDocument(newPhotoId, bytes, security.canonicalMimeType);

        const previousPhotoId = vehicle.photoDocId;
        const nowIso = new Date().toISOString();

        await updateState((prev) => ({
          ...prev,
          vehicles: prev.vehicles.map((v) =>
            v.id === vehicle.id
              ? { ...v, photoDocId: newPhotoId, updatedAt: nowIso }
              : v
          ),
        }));

        if (previousPhotoId && previousPhotoId !== newPhotoId) {
          await vault.deleteDocument(previousPhotoId).catch(() => undefined);
        }

        return { ok: true, photoDocId: newPhotoId };
      } catch {
        return { ok: false, reason: 'read_error' };
      }
    },
    [vault, updateState]
  );

  const removeVehiclePhoto = useCallback(
    async (vehicle: Vehicle): Promise<void> => {
      const previousPhotoId = vehicle.photoDocId;
      if (!previousPhotoId) return;

      const nowIso = new Date().toISOString();
      await updateState((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicle.id
            ? { ...v, photoDocId: undefined, updatedAt: nowIso }
            : v
        ),
      }));

      await vault.deleteDocument(previousPhotoId).catch(() => undefined);
    },
    [vault, updateState]
  );

  return { uploadVehiclePhoto, removeVehiclePhoto };
}
