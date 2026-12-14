"""JSON command line used by the server.

  python -m reel_engine.cli analyze-media <request.json>   -> analysed media (stdout JSON)
  python -m reel_engine.cli plan <request.json>            -> plan with layers (stdout JSON)
"""

import json
import math
import sys
from pathlib import Path


def analyze_media(req: dict) -> dict:
    from .analyze_clips import analyze_items

    clips = analyze_items(req["items"], Path(req["cache"]) if req.get("cache") else None)
    # drop heavy per-sample data the server does not need to ship around, keep what the planner needs
    return {"clips": clips}


def plan(req: dict) -> dict:
    from .evaluate import evaluate
    from .plan import make_plan

    clips = req["clips"]
    index = {c["id"]: i for i, c in enumerate(clips)}
    pins = {}
    for p in req.get("pins", []):
        if p["mediaId"] in index:
            pins[p["role"]] = (index[p["mediaId"]], float(p["start"]), float(p["end"]))
    order = [index[m] for m in req.get("order", []) if m in index] or None
    result = make_plan(
        req["song"], clips, float(req["start"]), float(req["end"]), req["arc"], int(req.get("seed", 1)),
        float(req.get("photoMix", 0.0)), float(req.get("finale", 1.8)), pins, bool(req.get("repeatPhotos", False)), order,
    )
    result["metrics"] = evaluate(result, clips, req["song"])
    return result


def clean(v):
    """Replace NaN/Infinity (not valid JSON) with null, recursively."""
    if isinstance(v, float):
        return v if math.isfinite(v) else None
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    return v


def main() -> int:
    if len(sys.argv) != 3 or sys.argv[1] not in ("analyze-media", "plan"):
        print(__doc__, file=sys.stderr)
        return 2
    req = json.loads(Path(sys.argv[2]).read_text())
    out = analyze_media(req) if sys.argv[1] == "analyze-media" else plan(req)
    json.dump(clean(out), sys.stdout, allow_nan=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
