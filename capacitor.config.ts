import { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId:   'app.polydesk',
  appName: 'PolyDesk',
  webDir:  'dist',
  server: {
    androidScheme: 'https',
    // Uncomment for live-reload during native dev (remove for production builds):
    // url: 'http://YOUR_LOCAL_IP:3000',
    // cleartext: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration:      800,
      backgroundColor:         '#07080f',
      showSpinner:             false,
      androidScaleType:        'CENTER_CROP',
      splashFullScreen:        true,
      splashImmersive:         true,
    },
    StatusBar: {
      style:           'DARK',
      backgroundColor: '#07080f',
    },
  },
  ios: {
    contentInset:   'always',
    // teamId: 'YOUR_APPLE_TEAM_ID',  ← fill in after creating Apple Dev account
  },
  android: {
    allowMixedContent: false,
    backgroundColor:   '#07080f',
  },
}

export default config
