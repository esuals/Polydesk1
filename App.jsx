import { useState, useEffect } from 'react'
import { GLOBAL_CSS } from './lib/styles'
import { initWallet } from './lib/wallet'
import { useScheduler } from './hooks/useScheduler'
import { useAuth } from './hooks/useAuth'
import { hasBinding } from './lib/walletBinding'
import { Toast } from './components/Toast'
import { WalletButton } from './components/WalletButton'
import { Ic } from './components/Icons'
import { LoginScreen }     from './pages/Auth/LoginScreen'
import { WalletBindScreen} from './pages/Auth/WalletBindScreen'
import { MarketsPage }     from './pages/Markets'
import { ScoutPage }       from './pages/Scout'
import { SchedulePage }    from './pages/Schedule/index'
import { PortfolioPage }   from './pages/Portfolio'

const TABS = [
  { id: 'markets',   label: 'Markets',   Icon: Ic.Markets  },
  { id: 'scout',     label: 'Scout',     Icon: Ic.Brain    },
  { id: 'schedule',  label: 'Schedule',  Icon: Ic.Clock    },
  { id: 'portfolio', label: 'Portfolio', Icon: Ic.Wallet   },
]

export default function App() {
  const [tab,         setTab]         = useState('markets')
  const [toast,       setToast]       = useState('')
  const [showBind,    setShowBind]    = useState(false)

  const { user, isLoggedIn, loading } = useAuth()
  const scheduler = useScheduler()

  // Initialise WalletConnect once on mount
  useEffect(() => { initWallet() }, [])

  // After login, check if wallet is bound
  useEffect(() => {
    if (isLoggedIn && user) {
      hasBinding().then(bound => { if (!bound) setShowBind(true) })
    }
  }, [isLoggedIn, user])

  // ── Show login if not authenticated ───────────────────────────────────────
  if (loading) {
    return (
      <>
        <style>{GLOBAL_CSS}</style>
        <div className="app" style={{ alignItems:'center', justifyContent:'center' }}>
          <span className="spinner" style={{ width:20, height:20, borderWidth:3 }}/>
        </div>
      </>
    )
  }

  if (!isLoggedIn) {
    return <LoginScreen onSuccess={() => {}}/>
  }

  // ── Prompt wallet binding after first login ───────────────────────────────
  if (showBind) {
    return (
      <WalletBindScreen
        onComplete={() => setShowBind(false)}
        onSkip={() => setShowBind(false)}
      />
    )
  }

  // Called from MarketDetail when user taps the Schedule button (single bet, immediate)
  function handleScheduleSingle({ market, side, amount }) {
    const bet = {
      id:          `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      question:    market.question,
      side,
      amount,
      offsetHours: 0,
      executeAt:   new Date().toISOString(),
      status:      'pending',
      fromPlan:    null,
      planCode:    null,
      note:        '',
    }
    scheduler.addBets([bet])
    setToast('Bet added to queue')
    setTab('schedule')
  }

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      <div className="app">

        {toast && <Toast msg={toast} onDone={() => setToast('')}/>}

        {/* Header */}
        <div className="header">
          <div className="logo">POLY<span>DESK</span></div>
          <WalletButton/>
        </div>

        {/* Page content */}
        <div className="content">
          {tab === 'markets'   && <MarketsPage   onScheduleSingle={handleScheduleSingle}/>}
          {tab === 'scout'     && <ScoutPage/>}
          {tab === 'schedule'  && (
            <SchedulePage
              pending={scheduler.pending}
              executed={scheduler.executed}
              addBets={scheduler.addBets}
              removeBet={scheduler.removeBet}
              clearExecuted={scheduler.clearExecuted}
            />
          )}
          {tab === 'portfolio' && <PortfolioPage/>}
        </div>

        {/* Bottom nav */}
        <nav className="nav">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`nav-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <div style={{ position:'relative' }}>
                <Icon/>
                {id === 'schedule' && scheduler.pending.length > 0 && (
                  <div className="badge badge-lime">{scheduler.pending.length}</div>
                )}
              </div>
              {label}
            </button>
          ))}
        </nav>

      </div>
    </>
  )
}
