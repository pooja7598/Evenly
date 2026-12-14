import { useEffect, useRef, useState } from 'react'

const SEEN_KEY = 'evenly.splashSeen'
const LOAD_LIMIT_MS = 1000

// Show the splash only on this phone's first visit. If storage is blocked
// (some private modes), skip it rather than risk showing it every time.
function firstVisit() {
  try {
    if (localStorage.getItem(SEEN_KEY)) return false
    localStorage.setItem('evenly.storageTest', '1')
    localStorage.removeItem('evenly.storageTest')
    return true
  } catch {
    return false
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString())
  } catch {
    // nothing to do
  }
}

// Full-screen logo video over the app on first open. The background matches the
// video's own Vermilion (#E26036 as browsers decode it) so there is no visible edge. The app (and the page a link points to,
// e.g. /join/<code>) loads underneath, so when the splash ends the person is
// already on the right page.
export default function Splash() {
  const [show, setShow] = useState(firstVisit)
  const [leaving, setLeaving] = useState(false)
  const videoRef = useRef(null)

  useEffect(() => {
    if (!show) return
    markSeen() // as soon as it starts, so it never shows again, even if the tab is closed mid-way
    const video = videoRef.current
    let started = false
    let fadeTimer
    const done = () => {
      setLeaving(true)
      fadeTimer = setTimeout(() => setShow(false), 200)
    }
    // iPhone Safari and in-app browsers only autoplay when muted is set as a property too.
    video.muted = true
    video.defaultMuted = true
    const onPlaying = () => {
      started = true
    }
    video.addEventListener('playing', onPlaying)
    video.addEventListener('ended', done)
    video.addEventListener('error', done)
    const p = video.play()
    if (p && p.catch) p.catch(done) // autoplay refused: go straight to the app
    const loadTimer = setTimeout(() => {
      if (!started) done()
    }, LOAD_LIMIT_MS)
    return () => {
      clearTimeout(loadTimer)
      clearTimeout(fadeTimer)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('ended', done)
      video.removeEventListener('error', done)
    }
  }, [show])

  if (!show) return null
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Skip intro"
      onClick={() => {
        setLeaving(true)
        setTimeout(() => setShow(false), 200)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') setShow(false)
      }}
      className={`fixed inset-0 z-50 cursor-pointer bg-[#E26036] transition-opacity duration-200 ${
        leaving ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src="/splash/evenly-splash.mp4"
        muted
        autoPlay
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        aria-hidden="true"
        className="pointer-events-none h-full w-full object-cover"
      />
    </div>
  )
}
