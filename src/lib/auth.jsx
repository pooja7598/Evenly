import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, isConfigured } from './supabase'

const AuthContext = createContext({ user: null, status: 'loading', error: null })

// Every phone gets a silent anonymous account on first visit.
// The session is kept in localStorage, so the same phone stays the same user.
export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, status: 'loading', error: null })

  useEffect(() => {
    if (!isConfigured) {
      setState({ user: null, status: 'error', error: 'missing-config' })
      return
    }
    let cancelled = false

    async function ensureUser() {
      const { data } = await supabase.auth.getSession()
      if (data.session?.user) {
        if (!cancelled) setState({ user: data.session.user, status: 'ready', error: null })
        return
      }
      const { data: signIn, error } = await supabase.auth.signInAnonymously()
      if (cancelled) return
      if (error) setState({ user: null, status: 'error', error: error.message })
      else setState({ user: signIn.user, status: 'ready', error: null })
    }
    ensureUser()

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user && !cancelled) {
        setState({ user: session.user, status: 'ready', error: null })
      }
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
