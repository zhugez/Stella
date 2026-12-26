import { duck } from "./sound";

let current: HTMLAudioElement | null = null;
let token = 0;

export function stopAudio() {
  token++;
  current?.pause();
  current = null;
  duck(false);
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  // Cancelling leaves a paused voice paused, and the next text silent.
  speechSynthesis.resume();
}

/** Play a recording, falling back to the device voice. Resolves when playback ends. */
export async function play(url: string | null | undefined, text: string, accent: "uk" | "us" = "uk", rate = 1, deviceFallback = true) {
  const spoken = speak(url, text, accent, rate, deviceFallback);
  const mine = token;
  duck(true);
  try {
    return await spoken;
  } finally {
    // Not when another sound has taken over: it is still being heard.
    if (mine === token) duck(false);
  }
}

async function speak(url: string | null | undefined, text: string, accent: "uk" | "us", rate: number, deviceFallback: boolean) {
  stopAudio();
  const mine = ++token;
  if (url) {
    const a = new Audio(url);
    a.playbackRate = rate;
    current = a;
    try {
      await a.play();
      await new Promise<void>((r) => {
        a.onended = () => r();
        a.onpause = () => r();
      });
      return "recorded" as const;
    } catch (e) {
      // Autoplay was blocked: the recording exists, the learner only has to press play.
      const blocked = !deviceFallback && (e as Error).name === "NotAllowedError";
      if (mine !== token || blocked) return "stopped" as const;
      current = null;
    }
  }
  if (!deviceFallback) return "unavailable" as const;
  if (!("speechSynthesis" in window)) return "unsupported" as const;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = accent === "uk" ? "en-GB" : "en-US";
  u.rate = rate * 0.95;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-") === u.lang);
  const best = voices.find((v) => /premium|enhanced|natural|google/i.test(v.name)) || voices[0];
  if (best) u.voice = best;
  return new Promise<"device" | "stopped" | "unsupported">((r) => {
    u.onend = () => r("device");
    // Browsers report our own cancel() as an error; anything else means nothing was heard.
    u.onerror = (e) => r(e.error === "canceled" || e.error === "interrupted" ? "stopped" : "unsupported");
    speechSynthesis.speak(u);
  });
}

/** Whether the device can read English aloud. Browsers may fill the voice list late, so an empty one gets 1.5 s. */
export async function hasDeviceVoice() {
  if (!("speechSynthesis" in window)) return false;
  for (let n = 0; n < 10 && !speechSynthesis.getVoices().length; n++) await new Promise((r) => setTimeout(r, 150));
  return speechSynthesis.getVoices().some((v) => /^en/i.test(v.lang));
}
