import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

async function bootstrap() {
  // Only initialise Capacitor native APIs when running inside a native shell
  if (window?.Capacitor?.isNativePlatform()) {
    try {
      const { SplashScreen }      = await import('@capacitor/splash-screen')
      const { StatusBar, Style }  = await import('@capacitor/status-bar')
      await StatusBar.setStyle({ style: Style.Dark })
      await StatusBar.setBackgroundColor({ color: '#07080f' })
      await SplashScreen.hide()
    } catch (e) {
      console.warn('Capacitor plugin init failed:', e)
    }
  }

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

bootstrap()
