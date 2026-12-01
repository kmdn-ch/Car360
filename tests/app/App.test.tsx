import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../../src/i18n';
import { App } from '../../src/app/App';

describe('App Phase 1 shell', () => {
  it('mounts cleanly with i18n French copy and initializes encrypted local storage', async () => {
    render(<App />);

    expect(screen.getByText('Car360')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Actif (AES-256-GCM)')).toBeInTheDocument();
    });
    expect(screen.getByText('117')).toBeInTheDocument();
  });
});
