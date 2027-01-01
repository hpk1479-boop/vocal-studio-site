// On iPhones a page says what its sound is for. Recording turns everything else down to the loudness of a phone call;
// playing is at full loudness and does not mind the mute switch. Other browsers have no such thing.
// purpose: 'play-and-record', 'playback' or 'auto'
export function useSoundFor(purpose, nav = navigator) {
  if (nav.audioSession) nav.audioSession.type = purpose;
}

const LONGEST = 0.6; // seconds: a slow wireless speaker. Some browsers tell far more than that, which is a mistake

// how far what is heard is behind what is played, in seconds: a little for a speaker, quite a bit for a wireless one
export function speakerDelay(ctx) {
  return [ctx.outputLatency, ctx.baseLatency].find((delay) => delay > 0 && delay <= LONGEST) ?? 0;
}
