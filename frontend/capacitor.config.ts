import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.qrpatrol.app',
  appName: 'QR Patrol',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#0B1220',
      launchShowDuration: 0,
      launchAutoHide: true,
    },
  },
}

export default config
