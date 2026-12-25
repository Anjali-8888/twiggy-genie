"use client";

import { useEffect, useState } from "react";

/** Reads one of Genie's replies aloud with the browser's own voice. */
export function ReadAloud({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);

  // Stop talking if the reply leaves the page, for example with "New chat".
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function toggle() {
    window.speechSynthesis.cancel(); // only one reply at a time
    if (speaking) {
      setSpeaking(false);
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en-IN";
    speech.onend = () => setSpeaking(false);
    speech.onerror = () => setSpeaking(false); // cancel() also ends up here
    setSpeaking(true);
    window.speechSynthesis.speak(speech);
  }

  return (
    <button type="button" onClick={toggle} className="text-sm underline">
      {speaking ? "Stop reading" : "🔊 Read aloud"}
    </button>
  );
}
