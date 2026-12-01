import { Capacitor } from '@capacitor/core';

export type RuntimePlatform = 'android' | 'ios' | 'web';

export function getRuntimePlatform(): RuntimePlatform {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') {
    return platform;
  }
  return 'web';
}

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform();
}

export function isNativePluginAvailable(pluginName: string): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(pluginName);
}
