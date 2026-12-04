import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/i18n';
import { App } from '../../src/app/App';
import { EncryptedIndexedDbStorage } from '../../src/storage';

describe('Car360 Mobile-Native UI flows (Onboarding -> Garage -> Contracts -> Incident -> Maintenance -> Purge)', () => {
  beforeEach(async () => {
    const storage = new EncryptedIndexedDbStorage();
    await storage.purgeAllData();
  });

  it('completes onboarding, registers vehicle, adds insurance, evaluates windshield-in-parking incident, logs oil expense, and purges cleanly', async () => {
    render(<App />);

    // 1. Onboarding Step 1
    await waitFor(() => {
      expect(screen.getByText('Bienvenue dans Car360')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Continuer/i }));

    // 2. Onboarding Step 2: Register vehicle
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

    // 3. Onboarding Step 3 -> Skip -> Step 4 -> Open Garage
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

    // 4. Dashboard header displays plate
    await waitFor(() => {
      expect(screen.getByText('VD 900123')).toBeInTheDocument();
    });

    // 4b. Edit active vehicle nickname & license plate from top bar
    fireEvent.click(
      screen.getByRole('button', { name: /Modifier le véhicule/i })
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/Surnom/i)).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Surnom/i), {
      target: { value: 'Familiale Demo' },
    });
    fireEvent.change(screen.getByLabelText(/Plaque/i), {
      target: { value: 'GE 456789' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/i }));

    await waitFor(() => {
      expect(screen.getByText('Familiale Demo')).toBeInTheDocument();
      expect(screen.getByText('GE 456789')).toBeInTheDocument();
    });

    // 4c. Upload vehicle photo (PNG) in Dashboard & verify rendered image
    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        writable: true,
        value: () => 'blob:mock-vehicle-photo',
      });
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        writable: true,
        value: () => undefined,
      });
    }
    const photoInput = screen.getByLabelText(/Photo du véhicule/i);
    const badFile = new File([new Uint8Array([1, 2, 3])], 'animated.gif', {
      type: 'image/gif',
    });
    fireEvent.change(photoInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(
        screen.getByText(/Format non pris en charge/i)
      ).toBeInTheDocument();
    });

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const validPhoto = new File([pngBytes], 'ma-voiture.png', {
      type: 'image/png',
    });
    fireEvent.change(photoInput, { target: { files: [validPhoto] } });
    await waitFor(() => {
      expect(
        screen.getByRole('img', { name: 'Familiale Demo' })
      ).toBeInTheDocument();
    });

    // 5. Verify bottom navigation bar shows the exact 5 tabs & navigate to Financement then Assurances
    const navButtons = screen
      .getByRole('navigation', { name: /Navigation principale/i })
      .querySelectorAll('button');
    expect(Array.from(navButtons).map((b) => b.textContent?.trim())).toEqual([
      'Aperçu',
      'Assurances',
      'Entretien',
      'Financement',
      'Documents',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /Financement/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Configurer un financement/i })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Importer contrat/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Assurances/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Ajouter une police/i })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Importer police/i })
    ).not.toBeInTheDocument();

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

    // 6. Go to Sinistre (Marche à suivre) -> Pare-brise + Garé + Tiers inconnu
    fireEvent.click(screen.getByRole('button', { name: /Sinistre/i }));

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

    // 7. Go to Entretien and log manual oil expense
    fireEvent.click(screen.getByRole('button', { name: /Entretien/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Ajouter une dépense/i })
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

    // 8. Open Paramètres and run GDPR/nLPD secure purge -> returns to Onboarding
    fireEvent.click(screen.getByRole('button', { name: /Paramètres/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Purger toutes les données locales/i })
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
