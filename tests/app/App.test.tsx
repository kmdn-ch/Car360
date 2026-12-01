import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/i18n';
import { App } from '../../src/app/App';
import { EncryptedIndexedDbStorage } from '../../src/storage';

describe('Car360 Phase 2 UI flows (Onboarding -> Garage -> Incident -> Maintenance -> Purge)', () => {
  beforeEach(async () => {
    const storage = new EncryptedIndexedDbStorage();
    await storage.purgeAllData();
  });

  it('completes onboarding, registers vehicle, adds insurance, evaluates windshield-in-parking incident, logs oil expense, and purges cleanly', async () => {
    render(<App />);

    // 1. Starts in Onboarding Step 1 (Country & Privacy)
    await waitFor(() => {
      expect(screen.getByText('Bienvenue dans Car360')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuer/i }));

    // 2. Onboarding Step 2: Register first vehicle
    await waitFor(() => {
      expect(screen.getByText('Enregistrez votre véhicule')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Marque/i), {
      target: { value: 'AlpinDemo' },
    });
    fireEvent.change(screen.getByLabelText(/Modèle/i), {
      target: { value: 'Tourer 200' },
    });
    fireEvent.change(screen.getByLabelText(/Plaque/i), {
      target: { value: 'VD 900123' },
    });
    fireEvent.change(screen.getByLabelText(/Kilométrage actuel/i), {
      target: { value: '42000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuer/i }));

    // 3. Onboarding Step 3 -> Skip initial PDF upload -> Step 4 -> Open Garage
    await waitFor(() => {
      expect(
        screen.getByText('Importez vos premiers contrats')
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Passer/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Votre garage chiffré est prêt')
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Accéder à mon garage/i })
    );

    // 4. Lands in Dashboard with active vehicle & plate
    await waitFor(() => {
      expect(screen.getByText('VD 900123')).toBeInTheDocument();
    });

    // 5. Go to Assurances & add a primary auto policy with Bris de glace (CHF 200)
    const insuranceButtons = screen.getAllByRole('button', {
      name: /Assurances/i,
    });
    fireEvent.click(insuranceButtons[0]!);

    await waitFor(() => {
      expect(screen.getByText('Assurances & Garanties')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Ajouter une police/i }));

    fireEvent.change(screen.getByLabelText(/Assureur/i), {
      target: { value: 'Assurance AlpinDemo SA' },
    });
    fireEvent.change(screen.getByLabelText(/N° de police/i), {
      target: { value: 'POL-990011' },
    });
    fireEvent.change(screen.getByLabelText(/Téléphone sinistres/i), {
      target: { value: '+41 800 000 111' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Assurance AlpinDemo SA' })
      ).toBeInTheDocument();
    });

    // 6. Go to Marche à suivre (Sinistre) -> default is Pare-brise + Garé + Tiers inconnu
    const incidentButtons = screen.getAllByRole('button', {
      name: /Sinistre/i,
    });
    fireEvent.click(incidentButtons[0]!);

    await waitFor(() => {
      expect(
        screen.getByText('Meilleure couverture disponible')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: 'Assurance AlpinDemo SA' })
    ).toBeInTheDocument();
    expect(screen.getByText('Bris de glace')).toBeInTheDocument();
    expect(screen.getByText(/Appeler la police \(117\)/i)).toBeInTheDocument();

    // 7. Go to Entretien and log a manual oil top-up expense
    const maintButtons = screen.getAllByRole('button', { name: /Entretien/i });
    fireEvent.click(maintButtons[0]!);

    await waitFor(() => {
      expect(
        screen.getByText('Entretien, Pneus & Accessoires')
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Ajouter une dépense/i })
    );
    fireEvent.change(screen.getByLabelText(/Intitulé/i), {
      target: { value: 'Appoint huile 1L' },
    });
    fireEvent.change(screen.getByLabelText(/Coût/i), {
      target: { value: '28.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Appoint huile 1L').length).toBeGreaterThan(0);
    });

    // 8. Go to Paramètres and run GDPR/nLPD Secure Purge -> returns to Onboarding
    const settingsButtons = screen.getAllByRole('button', {
      name: /Paramètres/i,
    });
    fireEvent.click(settingsButtons[0]!);

    await waitFor(() => {
      expect(
        screen.getByText(/Purger toutes les données locales/i)
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Purger toutes les données locales/i })
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Confirmer la suppression/i })
    );

    await waitFor(() => {
      expect(screen.getByText('Bienvenue dans Car360')).toBeInTheDocument();
    });
  });
});
