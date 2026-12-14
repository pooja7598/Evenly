import { Routes, Route } from 'react-router'
import { AuthProvider, useAuth } from './lib/auth'
import { Page, Header, Main, Notice, Loading } from './components/ui'
import Home from './screens/Home'
import StartTrip from './screens/StartTrip'
import TripPage from './screens/TripPage'
import Join from './screens/Join'
import AddBill from './screens/AddBill'
import MyShare from './screens/MyShare'
import CloseTrip from './screens/CloseTrip'
import Settle from './screens/Settle'
import ComingBack from './screens/ComingBack'
import GoAgainScreen from './screens/GoAgain'
import Splash from './components/Splash'

function Gate({ children }) {
  const { status, error } = useAuth()
  if (status === 'ready') return children
  return (
    <Page>
      <Header title="Hello" />
      <Main>
        {status === 'loading' && <Loading label="Getting your phone ready…" />}
        {status === 'error' && error === 'missing-config' && (
          <Notice title="Supabase isn't connected yet">
            Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment, then reload.
          </Notice>
        )}
        {status === 'error' && error !== 'missing-config' && (
          <Notice title="Couldn't sign this phone in">
            {error}. Check that anonymous sign-ins are turned on in Supabase.
          </Notice>
        )}
      </Main>
    </Page>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Gate>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/start" element={<StartTrip />} />
          <Route path="/trips/:tripId" element={<TripPage />} />
          <Route path="/trips/:tripId/bills/new" element={<AddBill />} />
          <Route path="/trips/:tripId/me" element={<MyShare />} />
          <Route path="/trips/:tripId/close" element={<CloseTrip />} />
          <Route path="/trips/:tripId/settle/:settlementId" element={<Settle />} />
          <Route path="/trips/:tripId/back" element={<ComingBack />} />
          <Route path="/trips/:tripId/again" element={<GoAgainScreen />} />
          <Route path="/join/:code" element={<Join />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Gate>
      <Splash />
    </AuthProvider>
  )
}
