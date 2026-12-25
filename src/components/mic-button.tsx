"use client";

import { useRef, useState } from "react";

// TypeScript has no built-in type for this browser feature, so we list the parts we use.
type SpeechToText = {
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechWindow = {
  SpeechRecognition?: new () => SpeechToText;
  webkitSpeechRecognition?: new () => SpeechToText;
};

/** Turns speech into text. It never sends the message: the user reads it and presses Send. */
export function MicButton({ onText }: { onText: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  const speech = useRef<SpeechToText | null>(null);

  function toggle() {
    if (listening) {
      speech.current?.stop();
      return;
    }
    const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as SpeechWindow;
    const Speech = SpeechRecognition ?? webkitSpeechRecognition;
    if (!Speech) {
      setProblem("Voice does not work in this browser. Please try Chrome.");
      return;
    }

    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.onresult = (event) => onText(event.results[0][0].transcript);
    recognition.onerror = (event) =>
      setProblem(
        event.error === "not-allowed" ? "Please allow the microphone in your browser." : "I didn't hear you. Please try again.",
      );
    recognition.onend = () => setListening(false);

    speech.current = recognition;
    setProblem("");
    setListening(true);
    recognition.start();
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        className="rounded-lg border border-zinc-400 px-3 py-2"
      >
        {listening ? "Listening…" : "🎤 Speak"}
      </button>
      {problem && (
        <p role="alert" className="order-last w-full text-sm">
          {problem}
        </p>
      )}
    </>
  );
}