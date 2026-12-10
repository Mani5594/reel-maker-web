import type { InFx, LoopFx, OutFx, TransitionType } from "@reel/composition";

interface Opt<T> { value: T; label: string; hint: string }

export const IN_OPTIONS: Opt<InFx>[] = [
  { value: "none", label: "None", hint: "Plain cut" },
  { value: "zoom", label: "Zoom settle", hint: "Starts zoomed in and settles" },
  { value: "pop", label: "Pop", hint: "A quick punch-in that eases back" },
  { value: "slide_up", label: "Slide up", hint: "Rises into place" },
  { value: "slide_left", label: "Slide in", hint: "Slides in from the side" },
  { value: "whip", label: "Whip", hint: "Fast sideways move with motion blur" },
  { value: "glitch", label: "Glitch", hint: "Brief jitter and brightness flicker" },
  { value: "fade", label: "Fade from black", hint: "Fades in from black (dips on a hard cut)" },
];

export const OUT_OPTIONS: Opt<OutFx>[] = [
  { value: "none", label: "None", hint: "Plain cut" },
  { value: "fade", label: "Fade to black", hint: "Fades out" },
  { value: "zoom", label: "Zoom out", hint: "Pushes in and fades" },
  { value: "pop", label: "Shrink", hint: "Shrinks away" },
  { value: "slide_down", label: "Slide down", hint: "Drops out" },
  { value: "slide_right", label: "Slide out", hint: "Slides out sideways" },
];

export const LOOP_OPTIONS: Opt<LoopFx>[] = [
  { value: "none", label: "None", hint: "No reaction to the music" },
  { value: "bounce", label: "Bounce", hint: "Pulses bigger on every hit" },
  { value: "shake", label: "Shake", hint: "Shakes on every hit" },
  { value: "punch", label: "Punch-in", hint: "One zoom punch when the shot starts" },
  { value: "flash", label: "Flash", hint: "White flash on every hit" },
  { value: "wobble", label: "Wobble", hint: "Rocks side to side on every hit" },
];

export const TRANSITION_OPTIONS: Opt<TransitionType>[] = [
  { value: "cut", label: "Hard cut", hint: "Instant change, on the hit" },
  { value: "crossfade", label: "Crossfade", hint: "Dissolves from the previous shot" },
  { value: "whip", label: "Whip pan", hint: "Slides the shots past each other" },
  { value: "zoom", label: "Zoom through", hint: "Zooms out of the previous shot into this one" },
  { value: "flash", label: "Flash", hint: "White flash between the shots" },
  { value: "glitch", label: "Glitch", hint: "Jittery swap" },
];

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
