import type { CSSProperties } from "react";

export interface InRealmLogoProps {
  size?: number;
  tone?: "dark" | "light";
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Shared InRealm brand mark: blue-violet gradient rounded square with meridian globe lines.
 */
export function InRealmLogo({
  size = 28,
  tone = "dark",
  showWordmark = true,
  subtitle,
  className,
  style,
}: InRealmLogoProps) {
  const textColor = tone === "dark" ? "#f8fafc" : "#0f172a";
  const subColor = tone === "dark" ? "#94a3b8" : "#64748b";
  const gradId = `inrealm-logo-grad-${size}-${tone}`;

  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: Math.max(6, Math.round(size * 0.3)),
        lineHeight: 1,
        userSelect: "none",
        ...style,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, display: "block" }}
      >
        <defs>
          <linearGradient id={gradId} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7c6cff" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="34" height="34" rx="10" fill={`url(#${gradId})`} />
        <circle cx="18" cy="18" r="10.2" stroke="#ffffff" strokeWidth="1.9" strokeOpacity="0.96" />
        <ellipse cx="18" cy="18" rx="4.9" ry="10.2" stroke="#ffffff" strokeWidth="1.6" strokeOpacity="0.9" />
        <path d="M8.3 14.5H27.7" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.88" strokeLinecap="round" />
        <path d="M8.3 21.5H27.7" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.88" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
          <span
            style={{
              fontSize: Math.max(14, Math.round(size * 0.68)),
              fontWeight: 800,
              letterSpacing: "-0.03em",
              color: textColor,
            }}
          >
            InRealm
          </span>
          {subtitle && (
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: subColor,
              }}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
