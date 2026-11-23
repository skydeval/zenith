/*
 * The YouTube player, framed by Horizon from its own origin. YouTube's own
 * controls are off: Horizon draws its own over the player and drives this
 * one by message ({hz: 'yt', cmd, arg}); this page reports what the player
 * is doing back ({hz: 'yt', state, time, duration, muted, volume, tracks, cc, title}). Messages are
 * taken only from, and sent only to, the page that framed it on this origin.
 */
const url = new URL(window.location)
const ORIGIN = url.origin

const tag = document.createElement("script")
tag.src = "https://www.youtube.com/iframe_api"
const firstScriptTag = document.getElementsByTagName('script')[0];
firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);

let player
let ready = false
let timer
/* Loop: Horizon's switch. At the end it starts again from the top. */
let loop = false
/*
 * Captions: the captions module is loaded at the start so the video's tracks
 * can be listed, and kept hidden until Horizon chooses one.
 */
let tracks = []
let cc = ''

function report() {
  if (!ready || window.parent === window) return
  window.parent.postMessage({
    hz: 'yt',
    state: player.getPlayerState(),
    time: player.getCurrentTime() || 0,
    duration: player.getDuration() || 0,
    muted: player.isMuted(),
    volume: player.getVolume(),
    tracks,
    cc,
    title: (player.getVideoData && player.getVideoData().title) || '',
  }, ORIGIN)
}

function onYouTubeIframeAPIReady() {
  let videoId = url.searchParams.get('videoId')
  videoId = decodeURIComponent(videoId)
  videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, "")
  if (videoId.length !== 11) throw new Error("Invalid video ID")

  let start = url.searchParams.get('start') || ''
  start = start.replace(/[^0-9]/g, "")

  player = new YT.Player('player', {
    width: "1000",
    height: "1000",
    videoId,
    playerVars: {
      autoplay: 1,
      start,
      rel: 0,
      loop: 0,
      playsinline: 1,
      controls: 0,
      disablekb: 1,
      fs: 0,
      iv_load_policy: 3,
      origin: ORIGIN
    },
    events: {
      onReady: (event) => {
        ready = true
        try { player.loadModule('captions') } catch {}
        event.target.playVideo()
        report()
        clearInterval(timer)
        timer = setInterval(report, 250)
      },
      onApiChange: () => {
        try {
          const list = player.getOption('captions', 'tracklist') || []
          tracks = list.map((t) => ({code: t.languageCode, name: t.displayName || t.languageName || t.languageCode}))
          if (!cc) player.setOption('captions', 'track', {})
        } catch {}
        report()
      },
      onStateChange: (e) => {
        if (e.data === 0 && loop) {
          player.seekTo(0, true)
          player.playVideo()
        }
        report()
      },
    },
  });
}

window.addEventListener('message', (e) => {
  if (e.origin !== ORIGIN || e.source !== window.parent || !ready) return
  const m = e.data
  if (!m || m.hz !== 'yt') return
  switch (m.cmd) {
    case 'play': player.playVideo(); break
    case 'pause': player.pauseVideo(); break
    case 'stop': player.seekTo(0, true); player.pauseVideo(); break
    case 'seek': if (typeof m.arg === 'number') player.seekTo(Math.max(0, m.arg), true); break
    case 'mute': player.mute(); break
    case 'unmute': player.unMute(); break
    case 'volume': if (typeof m.arg === 'number') { player.setVolume(Math.max(0, Math.min(100, m.arg))); if (m.arg > 0) player.unMute() } break
    case 'loop': loop = !!m.arg; break
    case 'captions':
      cc = typeof m.arg === 'string' ? m.arg : ''
      try {
        if (cc) {
          player.loadModule('captions')
          player.setOption('captions', 'track', {languageCode: cc})
        } else player.setOption('captions', 'track', {})
      } catch {}
      break
  }
  report()
})
