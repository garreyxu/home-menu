"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type SpeechRecognition = {
  lang: string;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
};

function speechConstructor() {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const subscribeSpeechSupport = () => () => {};

function abortRecognition(active: SpeechRecognition | null) {
  if (!active) return;
  active.onresult = active.onerror = active.onend = null;
  active.abort();
}

export function useInventorySpeech(onTranscript: (value: string) => void) {
  const supported = useSyncExternalStore(
    subscribeSpeechSupport,
    () => Boolean(speechConstructor()),
    () => false,
  );
  const recognition = useRef<SpeechRecognition | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => abortRecognition(recognition.current), []);

  function stop() {
    const active = recognition.current;
    recognition.current = null;
    setListening(false);
    setError("");
    abortRecognition(active);
  }

  function toggle() {
    if (recognition.current) {
      stop();
      return;
    }
    const Recognition = speechConstructor();
    if (!Recognition) return;
    setError("");
    try {
      const active = new Recognition();
      recognition.current = active;
      active.lang = "zh-CN";
      active.onresult = ({ results }) => {
        const transcript = Array.from(
          results,
          (result) => result[0]?.transcript ?? "",
        )
          .join(" ")
          .trim();
        if (transcript) onTranscript(transcript);
        else setError("没有听到食材名称，请再说一次或手录。");
      };
      active.onerror = () => setError("语音识别失败，请检查麦克风权限或手录。");
      active.onend = () => {
        recognition.current = null;
        setListening(false);
      };
      active.start();
      setListening(true);
    } catch {
      recognition.current = null;
      setListening(false);
      setError("无法启动语音识别，请改用手录。");
    }
  }

  return { supported, listening, error, stop, toggle };
}
