import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ch.kmdn.car360',
  appName: 'Car360',
  webDir: 'dist',
  android: {
    backgroundColor: '#05070B',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#05070B',
    contentInset: 'automatic',
  },
};

export default config;
