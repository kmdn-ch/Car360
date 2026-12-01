import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ch.kmdn.car360',
  appName: 'Car360',
  webDir: 'dist',
  android: {
    backgroundColor: '#0B0F17',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#0B0F17',
    contentInset: 'automatic',
  },
};

export default config;
