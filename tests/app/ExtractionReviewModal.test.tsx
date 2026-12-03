import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../src/i18n';
import { ExtractionReviewModal } from '../../src/features/vault/ExtractionReviewModal';
import {
  RulesOnlyIntelligenceEngine,
  buildOcrResultFromPages,
} from '../../src/intelligence';
import { SYNTHETIC_CH_REGISTRATION_TEXT } from '../fixtures/syntheticDocuments';

describe('ExtractionReviewModal cancel-confirmation guardrail', () => {
  it('blocks backdrop close, asks confirmation before cancelling, and allows direct validation', async () => {
    const rules = new RulesOnlyIntelligenceEngine();
    const ocrResult = buildOcrResultFromPages([SYNTHETIC_CH_REGISTRATION_TEXT]);
    const envelope = await rules.extract({
      documentId: 'doc-review-guard',
      hintKind: 'vehicle_registration',
      ocrResult,
    });

    const onConfirm = vi.fn();
    const onStoreOnly = vi.fn();

    render(
      <ExtractionReviewModal
        open
        filename="permis-demo.jpg"
        envelope={envelope}
        ocrResult={ocrResult}
        needsOcr={false}
        onConfirm={onConfirm}
        onStoreOnly={onStoreOnly}
      />
    );

    // 1. Clicking backdrop must NOT close or trigger onStoreOnly
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(onStoreOnly).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Êtes-vous sûr de vouloir annuler ?')
    ).not.toBeInTheDocument();

    // 2. Clicking X displays the confirmation prompt without closing
    fireEvent.click(screen.getByRole('button', { name: /Fermer/i }));
    expect(
      screen.getByText('Êtes-vous sûr de vouloir annuler ?')
    ).toBeInTheDocument();
    expect(onStoreOnly).not.toHaveBeenCalled();

    // 3. Clicking "Continuer la vérification" returns to the review form
    fireEvent.click(
      screen.getByRole('button', { name: /Continuer la vérification/i })
    );
    expect(
      screen.queryByText('Êtes-vous sûr de vouloir annuler ?')
    ).not.toBeInTheDocument();

    // 4. Pressing Escape also asks confirmation; confirming exits via onStoreOnly
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.getByText('Êtes-vous sûr de vouloir annuler ?')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Oui, annuler/i }));
    expect(onStoreOnly).toHaveBeenCalledTimes(1);

    // 5. Clicking "Valider et répartir dans les onglets" closes directly via onConfirm
    fireEvent.click(
      screen.getByRole('button', {
        name: /Valider et répartir dans les onglets/i,
      })
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
