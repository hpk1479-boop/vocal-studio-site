// On iPhones a page says what its sound is for. Recording turns everything else down to the loudness of a phone call;
// playing is at full loudness and does not mind the mute switch. Other browsers have no such thing.
// purpose: 'play-and-record', 'playback' or 'auto'
export function useSoundFor(purpose, nav = navigator) {
  if (nav.audioSession) nav.audioSession.type = purpose;
}
