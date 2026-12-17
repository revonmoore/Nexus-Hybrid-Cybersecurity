/* The strip under a game while the computer plays it: what is happening, a sound switch, and a Play button. */
export function DemoBar({ muted, onSound, onPlay, play = "Play it yourself" }: { muted: boolean; onSound: () => void; onPlay: () => void; play?: string }) {
  return (
    <div className="bb-demo" role="group" aria-label="Demo controls">
      <span><i>AI DEMO</i> The computer is playing{muted ? " · sound off" : " · sound on"}</span>
      <div>
        <button className="lb-btn" aria-pressed={!muted} title="Turn the demo sound on or off" onClick={onSound}>{muted ? "Sound OFF" : "Sound ON"}</button>
        <button className="lb-btn" onClick={onPlay}>{play}</button>
      </div>
    </div>
  );
}
