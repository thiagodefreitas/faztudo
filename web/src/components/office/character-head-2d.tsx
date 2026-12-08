import { useId } from "react"
import type { HeadSilhouette } from "./avatar"

type Expression = "friendly" | "focused" | "resting"

const SHELL: Record<Exclude<HeadSilhouette, "human">, string> = {
  round_one_antenna: "M-11 0C-11-7-7-10 0-10S11-7 11 0 7 9 0 9-11 6-11 0Z",
  square_visor: "M-11-3Q-11-9-5-9H5Q11-9 11-3V4Q11 9 5 9H-5Q-11 9-11 4Z",
  round_pointed_ears: "M-11 0Q-11-7-6-8Q0-10 6-8Q11-7 11 0Q11 9 0 9Q-11 9-11 0Z",
  one_big_eye: "M-10.5 0A10.5 10 0 1 1 10.5 0A10.5 10 0 1 1-10.5 0Z",
  square_side_bolts: "M-10-4Q-10-8-6-9H6Q10-8 10-4V5Q10 9 6 9H-6Q-10 9-10 5Z",
  wide_two_antennae: "M-12 0Q-12-8-4-8H4Q12-8 12 0Q12 8 4 8H-4Q-12 8-12 0Z",
  neutral: "M-10 0Q-10-9 0-9Q10-9 10 0Q10 9 0 9Q-10 9-10 0Z",
}

export function CharacterHead2D({ silhouette, accent, soft, expression }: {
  silhouette: HeadSilhouette
  accent: string
  soft: string
  expression: Expression
}) {
  const shellId = useId()
  if (silhouette === "human") {
    return (
      <g aria-hidden="true">
        <path d="M-10-1C-11-7-7-11-1-11 6-12 11-7 10 0Z" fill="#304354" />
        <circle cx="-8.8" cy="1" r="2" fill="#e3a980" />
        <circle cx="8.8" cy="1" r="2" fill="#e3a980" />
        <path d="M-8-0.8Q-4-2-2-6Q0-2 8-2V2Q7 9 0 9Q-7 9-8 2Z" fill="#f1c29f" />
        <path d="M-4 0H-2M2 0H4" stroke="#754b40" strokeWidth="0.9" strokeLinecap="round" />
        <ellipse cx="-3" cy="1.9" rx="0.9" ry="1.15" fill="#293344" />
        <ellipse cx="3" cy="1.9" rx="0.9" ry="1.15" fill="#293344" />
        <path d="M-2.2 5Q0 6.7 2.2 5" fill="none" stroke="#975749" strokeWidth="0.9" strokeLinecap="round" />
      </g>
    )
  }

  const resting = expression === "resting"
  const focus = expression === "focused"
  const edge = `color-mix(in srgb, ${accent} 52%, #455169)`
  const warm = `color-mix(in srgb, ${accent} 14%, #fff8f0)`
  const face = `url(#${shellId})`
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id={shellId} x1="0" x2="0.65" y1="0" y2="1">
          <stop stopColor={`color-mix(in srgb, ${accent} 28%, #f5f8ff)`} />
          <stop offset="1" stopColor={`color-mix(in srgb, ${accent} 68%, #778ba6)`} />
        </linearGradient>
      </defs>
      {silhouette === "round_one_antenna" && (
        <g transform="rotate(-10 -2 -8)">
          <path d="M-2-8V-12.5" stroke={edge} strokeWidth="1.65" strokeLinecap="round" />
          <circle cx="-2" cy="-13" r="2" fill="#ffce73" stroke={edge} strokeWidth="0.7" />
        </g>
      )}
      {silhouette === "round_pointed_ears" && (
        <path d="M-10-3-9-12Q-8-13-3-8M10-3 9-12Q8-13 3-8" fill={face} stroke={edge} strokeWidth="1.1" strokeLinejoin="round" />
      )}
      {silhouette === "wide_two_antennae" && (
        <path d="M-6-6-9-10M6-6 9-10" fill="none" stroke={edge} strokeWidth="2.5" strokeLinecap="round" />
      )}
      {silhouette === "square_side_bolts" && (
        <path d="M-10 0H-12M10 0H12" fill="none" stroke={edge} strokeWidth="4.6" strokeLinecap="round" />
      )}
      <path d={SHELL[silhouette]} fill={face} stroke={edge} strokeWidth="0.8" />
      <path d="M-6.5-6.4Q-3-8.1 2-7.5" fill="none" stroke="white" strokeOpacity="0.74" strokeWidth="1.1" strokeLinecap="round" />
      {silhouette === "one_big_eye" ? (
        <>
          <circle cy="-0.5" r="6.25" fill="#53536f" />
          <circle cy="-0.4" r="4.9" fill={warm} />
          {resting ? <path d="M-2.3-0.3Q0 1 2.3-0.3" fill="none" stroke="#33374f" strokeWidth="1.1" strokeLinecap="round" /> : (
            <>
              <circle cx="0.35" cy="-0.35" r="2.6" fill="#343b55" />
              <circle cx="-0.45" cy="-1.25" r="0.8" fill="#fff" />
            </>
          )}
          <path d="M-2.1 6.1Q0 7.7 2.1 6.1" fill="none" stroke={edge} strokeWidth="0.9" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M-8 0Q-8-4.9-2.9-4.9H2.9Q8-4.9 8 0Q8 5.6 0 5.6Q-8 5.6-8 0Z" fill={warm} stroke={edge} strokeWidth="0.65" />
          {resting ? (
            <path d="M-5-0.4Q-3.1 1.2-1.4-0.4M1.4-0.4Q3.1 1.2 5-0.4" fill="none" stroke="#313c53" strokeWidth="1.15" strokeLinecap="round" />
          ) : (
            <>
              <ellipse cx="-3" cy="-0.45" rx="1.45" ry={focus ? 1.5 : 2} fill="#313c53" />
              <ellipse cx="3" cy="-0.45" rx="1.45" ry={focus ? 1.5 : 2} fill="#313c53" />
              <circle cx="-3.4" cy="-1.15" r="0.44" fill="white" />
              <circle cx="2.6" cy="-1.15" r="0.44" fill="white" />
              {!focus && <path d="M-6.1 2.15H-5M5 2.15H6.1" stroke="#db8178" strokeWidth="1" strokeLinecap="round" />}
            </>
          )}
          <path d={focus || resting ? "M-1.45 2.7H1.45" : "M-1.8 2.2Q0 3.8 1.8 2.2"} fill="none" stroke="#624d56" strokeWidth="0.8" strokeLinecap="round" />
        </>
      )}
      <path d="M-4.2 7.2H3.5" stroke={soft} strokeOpacity="0.56" strokeWidth="0.75" strokeLinecap="round" />
    </g>
  )
}
