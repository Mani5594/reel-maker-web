import { ARC_INFO, ARC_ORDER, type ArcId, type SongInfo } from "@reel/composition";
import { ArcCurve } from "../components";
import { Icon } from "../ui/Icon";

interface Props {
  arc: ArcId;
  song: SongInfo;
  range: { start: number; end: number };
  onArc: (a: ArcId) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StyleStep({ arc, song, range, onArc, onBack, onNext }: Props) {
  const len = (range.end - range.start).toFixed(1);
  const name = song.name.replace(/\.[^.]+$/, "");
  return (
    <section className="step">
      <h1 className="display">Choose a pacing style</h1>
      <p className="lede">Each curve previews shot length across your {len} s selection of {name} ({song.bpm} BPM). Every cut still lands on a hit in your song, and you can change everything in the editor.</p>
      <div className="cards">
        {ARC_ORDER.map((id) => {
          const a = ARC_INFO[id];
          const on = arc === id;
          return (
            <button
              key={id} className={`card style-card ${on ? "selected" : ""}`} onClick={() => onArc(id)} aria-pressed={on}
              title={`${a.differs}\nBest for: ${a.bestFor}`}
            >
              <div className="card-top"><h3>{a.label}</h3>{on && <span className="pill sel">Selected</span>}</div>
              <p className="card-desc">{a.description}</p>
              <div className="curve-box"><ArcCurve arc={id} song={song} range={range} /></div>
            </button>
          );
        })}
      </div>
      <p className="payoff-note"><Icon name="graphic_eq" className="amber" /> Every style ends on a payoff moment while the music fades out.</p>
      <footer className="wizard-footer">
        <button className="glass" onClick={onBack}><Icon name="arrow_back" />Back</button>
        <button className="primary" onClick={onNext}>Next: add media <Icon name="arrow_forward" /></button>
      </footer>
    </section>
  );
}
