import { ARC_INFO, ARC_ORDER, type ArcId, type SongInfo } from "@reel/composition";
import { ArcCurve } from "../components";

export function StyleStep({ arc, song, range, onArc, onBack, onNext }: { arc: ArcId; song: SongInfo; range: { start: number; end: number }; onArc: (a: ArcId) => void; onBack: () => void; onNext: () => void }) {
  return (
    <section className="step">
      <h2>2. Choose a pacing style</h2>
      <p className="muted">
        This decides how the cuts speed up and slow down over the reel. "Follow the music" reads your song; the others are fixed patterns. Every cut still lands on a hit in your song. You can change everything afterwards in the editor.
      </p>
      <div className="cards">
        {ARC_ORDER.map((id) => {
          const a = ARC_INFO[id];
          return (
            <button key={id} className={`card ${arc === id ? "selected" : ""}`} onClick={() => onArc(id)} aria-pressed={arc === id}>
              <div className="card-head"><b>{a.label}</b><span className="muted">{a.tagline}</span></div>
              <ArcCurve arc={id} song={song} range={range} />
              <p>{a.description}</p>
              <p className="diff"><b>How it differs:</b> {a.differs}</p>
              <p className="muted"><b>Best for:</b> {a.bestFor}</p>
            </button>
          );
        })}
      </div>
      <div className="row between">
        <button onClick={onBack}>← Back</button>
        <button className="primary" onClick={onNext}>Next: add photos &amp; videos →</button>
      </div>
    </section>
  );
}
