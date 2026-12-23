"use client";

import { useState, type RefObject } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { keyText } from "./name-keyboard";
import { loadSoundEnabled, playKeySound, saveSoundEnabled, type KeySoundKind } from "./key-sounds";

type Key =
  | { kind: "char"; value: string; flex?: number }
  | { kind: "space"; flex: number }
  | { kind: "delete" | "caps" | "return"; flex: number };

type Row = { keys: Key[]; width?: string };

const chars = (values: string[]): Key[] => values.map((value) => ({ kind: "char", value, flex: 1 }));

const ROWS: Row[] = [
  {
    keys: [
      ...chars(["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="]),
      { kind: "delete", flex: 1.45 },
    ],
  },
  {
    keys: chars(["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]", "\\"]),
    width: "90%",
  },
  {
    keys: [
      { kind: "caps", flex: 1.35 },
      ...chars(["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"]),
      { kind: "return", flex: 2.05 },
    ],
  },
  {
    keys: chars(["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"]),
    width: "69%",
  },
  {
    keys: [{ kind: "space", flex: 6.2 }],
    width: "43%",
  },
];

const KEY = "relative flex h-10 min-w-0 touch-manipulation select-none items-center justify-center overflow-hidden rounded-[9px] px-0.5 font-semibold leading-none transition-[transform,filter,box-shadow] duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6821f] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f6f0eb] active:translate-y-[2px] motion-reduce:transition-none motion-reduce:active:translate-y-0 sm:h-11 sm:rounded-[11px] sm:px-1 dark:focus-visible:ring-offset-[#2b2623]";

const IVORY = "border border-[#e1d6ce] bg-linear-to-b from-white via-[#fffdfb] to-[#f1e9e2] text-[#241f1c] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_3px_0_#cec4bc,0_7px_12px_-4px_rgba(45,32,24,0.30)] hover:brightness-[1.02] active:shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_1px_0_#cec4bc,0_2px_4px_-2px_rgba(45,32,24,0.24)] dark:border-white/10 dark:from-[#4e4743] dark:via-[#433c39] dark:to-[#36312e] dark:text-[#fbf7f3] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_0_#1a1614,0_7px_12px_-4px_rgba(0,0,0,0.65)] dark:hover:brightness-110 dark:active:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_1px_0_#1a1614,0_2px_4px_-2px_rgba(0,0,0,0.55)]";

const GRAPHITE = "border border-[#1b1614] bg-linear-to-b from-[#514a46] via-[#3e3835] to-[#2b2624] text-[#fbf7f3] shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_3px_0_#151210,0_7px_12px_-4px_rgba(35,25,18,0.40)] hover:brightness-110 active:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_1px_0_#151210,0_2px_4px_-2px_rgba(35,25,18,0.35)] dark:border-black/40 dark:from-[#665d58] dark:via-[#514a46] dark:to-[#3d3834] dark:text-[#fbf7f3] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_0_#141110,0_7px_12px_-4px_rgba(0,0,0,0.6)] dark:hover:brightness-110 dark:active:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_1px_0_#141110,0_2px_4px_-2px_rgba(0,0,0,0.5)]";

const ORANGE = "border border-[#c65f0a] bg-linear-to-b from-[#ff9a4d] via-[#f6821f] to-[#dc6b0c] text-[#2a1405] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_3px_0_#9d4405,0_8px_14px_-4px_rgba(246,130,31,0.55)] hover:brightness-[1.05] active:shadow-[inset_0_1px_0_rgba(255,255,255,0.30),0_1px_0_#9d4405,0_2px_5px_-2px_rgba(157,68,5,0.45)] dark:border-[#b85609] dark:from-[#ff9a4d] dark:via-[#f6821f] dark:to-[#dc6b0c] dark:text-[#2a1405] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.40),0_3px_0_#7c3504,0_8px_14px_-4px_rgba(246,130,31,0.4)] dark:hover:brightness-[1.05] dark:active:shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_1px_0_#7c3505,0_2px_5px_-2px_rgba(0,0,0,0.4)]";

const SOUND_BUTTON = "flex h-7 touch-manipulation items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold leading-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6821f] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f6f0eb] dark:focus-visible:ring-offset-[#2b2623]";

export type NameKeyboardProps = {
  rootRef?: RefObject<HTMLDivElement | null>;
  onInsert: (text: string) => void;
  onBackspace: () => void;
  onReturn: () => void;
};

function soundKind(key: Key): KeySoundKind {
  if (key.kind === "return") return "return";
  if (key.kind === "delete") return "delete";
  if (key.kind === "caps") return "caps";
  return "char";
}

/** Tactile on-screen keyboard for the optional name on a receipt. */
export function NameKeyboard({ rootRef, onInsert, onBackspace, onReturn }: NameKeyboardProps) {
  const [caps, setCaps] = useState(false);
  const [soundOn, setSoundOn] = useState(loadSoundEnabled);

  function press(key: Key, withSound = false) {
    if (withSound) playKeySound(soundKind(key), soundOn);
    if (key.kind === "char") {
      const isLetter = /^[a-z]$/.test(key.value);
      onInsert(keyText(key.value, caps && isLetter));
    } else if (key.kind === "space") {
      onInsert(" ");
    } else if (key.kind === "delete") {
      onBackspace();
    } else if (key.kind === "caps") {
      setCaps((on) => !on);
    } else if (key.kind === "return") {
      onReturn();
    }
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    saveSoundEnabled(next);
    if (next) playKeySound("caps", true);
  }

  return (
    <div ref={rootRef} id="pay-name-keyboard" role="group" aria-label="On-screen keyboard" data-name-keyboard
      className="w-full max-w-[700px] select-none rounded-[24px] border border-[#d9cfc7] bg-linear-to-b from-[#fbf8f5] via-[#f3ede7] to-[#e8dfd7] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_26px_60px_-18px_rgba(35,22,14,0.55),0_8px_20px_-8px_rgba(35,22,14,0.28)] dark:border-white/10 dark:from-[#35302d] dark:via-[#292522] dark:to-[#211d1b] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_26px_60px_-18px_rgba(0,0,0,0.85)] sm:rounded-[26px] sm:p-3.5">
      <div className="mb-2 flex items-center justify-between px-1 sm:mb-2.5">
        <div className="flex items-center gap-2 text-[11px] font-medium text-[#7b7067] dark:text-[#b9aea5]">
          <span aria-hidden="true"
            className={`size-1.5 rounded-full transition-colors duration-150 ${caps ? "bg-[#f6821f] shadow-[0_0_0_3px_rgba(246,130,31,0.2)]" : "bg-[#c8beb6] dark:bg-[#5b524d]"}`} />
          <span>Caps lock {caps ? "on" : "off"}</span>
        </div>
        <button type="button" aria-label={soundOn ? "Mute key sounds" : "Enable key sounds"} aria-pressed={soundOn}
          onMouseDown={(e) => e.preventDefault()} onClick={toggleSound}
          className={`${SOUND_BUTTON} ${soundOn ? "border-[#f6821f]/35 bg-[#f6821f]/10 text-[#9e4a08] hover:bg-[#f6821f]/20 dark:text-[#ffb376]" : "border-black/[0.08] bg-black/[0.04] text-[#7b7067] hover:bg-black/[0.07] dark:border-white/10 dark:bg-white/[0.05] dark:text-[#b9aea5] dark:hover:bg-white/[0.09]"}`}>
          {soundOn
            ? <Volume2 aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
            : <VolumeX aria-hidden="true" className="size-3.5" strokeWidth={2.2} />}
          Sound
        </button>
      </div>

      {ROWS.map((row, rowIndex) => (
        <div key={rowIndex} style={{ width: row.width ?? "100%" }}
          className={`mx-auto flex gap-[5px] sm:gap-[7px] ${rowIndex > 0 ? "mt-[5px] sm:mt-[7px]" : ""}`}>
          {row.keys.map((key, keyIndex) => {
            const style = { flex: `${key.flex ?? 1} 1 0%` };
            const isLetter = key.kind === "char" && /^[a-z]$/.test(key.value);
            const label = key.kind === "char"
              ? (isLetter ? (caps ? key.value.toUpperCase() : key.value) : key.value)
              : key.kind === "space" ? "" : key.kind;
            const armed = key.kind === "caps" && caps;
            const tone = key.kind === "return" || armed ? ORANGE : key.kind === "char" || key.kind === "space" ? IVORY : GRAPHITE;
            const labelSize = key.kind === "char"
              ? "text-[13px] sm:text-[15px]"
              : "text-[9px] tracking-[-0.01em] sm:text-[15px] sm:tracking-normal";
            const name = key.kind === "char"
              ? key.value.toUpperCase()
              : key.kind === "space" ? "Space" : key.kind === "caps" ? "Caps lock" : key.kind === "return" ? "Return" : "Delete";

            return (
              <button key={keyIndex} type="button" style={style} data-key={key.kind === "char" ? key.value : key.kind}
                aria-label={name} aria-pressed={key.kind === "caps" ? armed : undefined}
                className={`${KEY} ${tone} ${labelSize}`}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={() => playKeySound(soundKind(key), soundOn)}
                onClick={(e) => press(key, e.detail === 0)}>
                {key.kind === "return" && <span aria-hidden="true" className="absolute right-2 top-2 size-1.5 rounded-full bg-white/85" />}
                {key.kind === "space"
                  ? <span aria-hidden="true" className="h-[3px] w-8 rounded-full bg-[#d7ccc3] shadow-[inset_0_1px_1px_rgba(80,60,45,0.25)] dark:bg-white/15" />
                  : label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
