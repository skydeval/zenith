/*
 * Reads a YouTube playlist's videos for Horizon Amp, so a playlist link can
 * be added as its songs. Nothing plays: the player only cues the list, and
 * this page reports its video ids once ({hz: 'yt-list', ids}) or that it
 * couldn't ({hz: 'yt-list', error: 'not embeddable' | 'empty' | 'no list'}), to the page that framed it on this
 * origin only.
 */
const url = new URL(window.location)
const ORIGIN = url.origin
const list = (url.searchParams.get('list') || '').replace(/[^a-zA-Z0-9_-]/g, '')

function send(m) {
  if (window.parent !== window) window.parent.postMessage({hz: 'yt-list', ...m}, ORIGIN)
}

if (!list) send({error: 'no list'})
else {
  const tag = document.createElement('script')
  tag.src = 'https://www.youtube.com/iframe_api'
  document.head.appendChild(tag)
}

let sent = false
/* YouTube's last error: 101 and 150 mean the video's owner doesn't allow other players. */
let lastError = 0
function onYouTubeIframeAPIReady() {
  const player = new YT.Player('player', {
    width: '320',
    height: '180',
    playerVars: {listType: 'playlist', list, autoplay: 0, controls: 0, origin: ORIGIN},
    events: {
      onReady: () => {
        /* Cue the list (nothing plays); it arrives a moment later. */
        try {
          player.cuePlaylist({listType: 'playlist', list})
        } catch {}
        /*
         * YouTube can hand the list over a piece at a time (sometimes just
         * the first video at first): it's sent once its length has held
         * still for a second, or whatever there is when time runs out.
         */
        let tries = 0
        let lastLength = 0
        let still = 0
        const look = () => {
          if (sent) return
          const ids = (player.getPlaylist && player.getPlaylist()) || []
          if (ids.length && ids.length === lastLength) still += 1
          else still = 0
          lastLength = ids.length
          if (ids.length && still >= 4) {
            sent = true
            send({ids})
          } else if (++tries < 80) setTimeout(look, 250)
          else {
            sent = true
            send(ids.length ? {ids} : {error: lastError === 101 || lastError === 150 ? 'not embeddable' : 'empty'})
          }
        }
        look()
      },
      /*
       * One video failing (removed, blocked where you are, or a format this
       * browser can't play) doesn't mean the list can't be read: the look
       * above carries on, and gives up only if no list ever arrives.
       */
      onError: (e) => {
        lastError = e.data
      },
    },
  })
}
