import { useId } from "react";
import { Package } from "lucide-react";
const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
export function Art({ kind }: { kind: string }) {
  const id = useId().replaceAll(":", "");
  const steel = "url(#s" + id + ")",
    graphite = "url(#g" + id + ")";
  if (!["pad", "filter", "plug", "disc", "belt"].includes(kind))
    return <Package className="art" strokeWidth={1} />;
  return (
    <svg
      viewBox="0 0 100 82"
      aria-hidden="true"
      className="art"
      stroke="#1b2a34"
      strokeLinejoin="round"
      strokeWidth="1.5"
    >
      <defs>
        <linearGradient id={"s" + id}>
          <stop stopColor="#74848e" />
          <stop offset=".23" stopColor="#f4f7f8" />
          <stop offset=".5" stopColor="#b2bfc7" />
          <stop offset=".8" stopColor="#687480" />
          <stop offset="1" stopColor="#d1dce3" />
        </linearGradient>
        <linearGradient id={"g" + id} x2=".28" y2="1">
          <stop stopColor="#656f78" />
          <stop offset=".65" stopColor="#303d47" />
          <stop offset="1" stopColor="#1f2c37" />
        </linearGradient>
      </defs>
      {kind === "disc" && (
        <g transform="translate(48 40) rotate(-30) scale(1 .79)">
          <circle cy="7" r="41" fill={graphite} />
          <circle r="41" fill={steel} />
          {[37, 31, 26].map((r) => (
            <circle
              key={r}
              r={r}
              fill="none"
              stroke="#707d88"
              strokeWidth=".7"
            />
          ))}
          <circle r="21" fill="#65717c" />
          <circle cy="-5" r="21" fill="#bcc5ca" />
          <circle cy="-5" r="10" fill={graphite} />
          {seq(5).map((i) => (
            <circle
              key={i}
              transform={"rotate(" + i * 72 + " 0 -5)"}
              cx="15"
              cy="-5"
              r="2.7"
              fill="#243441"
            />
          ))}
          {seq(18).map((i) => (
            <path
              key={i}
              transform={"rotate(" + i * 20 + ")"}
              d="M32 2l2 -6"
              stroke="#61707e"
            />
          ))}
        </g>
      )}
      {kind === "pad" &&
        [0, 1].map((i) => (
          <g
            key={i}
            transform={
              i ? "translate(12 45) rotate(-15)" : "translate(0 22) rotate(-9)"
            }
          >
            <path
              fill={graphite}
              d="M3 9h6l6-9Q34-8 65 0l6 9h6v10l-6 2-4 9H13l-4-9H3z"
            />
            <path
              fill={steel}
              d="M3 5h6l6-9Q34-12 65-4l6 9h6v10l-6 2-4 9H13l-4-9H3z"
            />
            <path fill={graphite} d="M13 8l6-9q22-7 42 0l6 9-5 14H18z" />
            <path
              d="M17 7l5-6q15-4 35 0m-16-3v20"
              fill="none"
              stroke="#94a1a7"
            />
            <path d="M18 19h44M40-2v22" />
            <circle cx="8" cy="10" r="1.5" />
            <circle cx="72" cy="10" r="1.5" />
          </g>
        ))}
      {kind === "filter" && (
        <g transform="translate(50 40) rotate(21)">
          <path d="M-25-24v46c0 18 50 18 50 0v-46z" fill="#d2572a" />
          <path d="M-25-24v41c0 18 50 18 50 0v-41z" fill={graphite} />
          {seq(8).map((i) => (
            <path
              key={i}
              d={`M${-21 + i * 6} ${1 - (3.5 - i) ** 2 * 0.38}v16`}
              stroke="#8794a2"
            />
          ))}
          <ellipse cy="-23" rx="26" ry="12" fill={steel} />
          <ellipse cy="-23" rx="22" ry="9" strokeWidth="3" fill="#bcc7ce" />
          <ellipse cy="-23" rx="6" ry="4" fill="#2e3842" />
          {seq(8).map((i) => (
            <ellipse
              key={i}
              cx={14 * Math.cos((i * Math.PI) / 4)}
              cy={-23 + 6 * Math.sin((i * Math.PI) / 4)}
              rx="2.2"
              ry="1.5"
              fill="#42515c"
              stroke="none"
            />
          ))}
        </g>
      )}
      {kind === "plug" && (
        <g transform="translate(50 42) rotate(50)">
          <path
            fill={steel}
            d="M-3-34v-12h6v12M-8 7h16v33H-8zM-6 40v6H2v-3H-3v-3z"
          />
          <rect x="-7" y="-35" width="14" height="39" rx="3" fill="#edf1f4" />
          {seq(5).map((i) => (
            <rect
              key={i}
              x="-9"
              y={-33 + 4 * i}
              width="18"
              height="4"
              rx="2"
              fill="#dde4e8"
              strokeWidth="1"
            />
          ))}
          <path d="M-7-8H7" stroke="#e75923" strokeWidth="4" />
          <path d="M-12 1h24v10h-24zM-11 13h22v5h-22z" fill={steel} />
          <path d="M-6 1v10M6 1v10" />
          {seq(6).map((i) => (
            <path key={i} d={`M-9 ${22 + 3 * i}l18 -2`} />
          ))}
        </g>
      )}
      {kind === "belt" && (
        <g transform="translate(50 40) rotate(-25) scale(1 .61)">
          <circle cy="8" r="34" fill="none" stroke="#2f3c45" strokeWidth="15" />
          <circle r="34" fill="none" stroke="#636f77" strokeWidth="12" />
          <circle r="26" fill="none" strokeWidth="5" strokeDasharray="4 3" />
        </g>
      )}
    </svg>
  );
}
