"use client";

import type { CSSProperties, ReactNode } from "react";

/**
 * ختم الشمع الذهبي + حبات الـ streak — مستخرجة من «انضباط الإغلاق» (discipline)
 * ومشتركة مع «صحتي وانضباطي». نفس الألوان والظلال بالضبط.
 */

export const SEAL_GOLD = { light: "#F0D580", base: "#D4AF37", dark: "#8a6c1c", ink: "#2A1F45", track: "#241B3D", line: "#352A57" };

export function WaxSeal({
  children, size = 92, rotate = -8, muted = false, className, style,
}: { children: ReactNode; size?: number; rotate?: number; muted?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-extrabold ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        background: muted
          ? SEAL_GOLD.track
          : `radial-gradient(circle at 35% 30%, ${SEAL_GOLD.light}, ${SEAL_GOLD.base} 55%, ${SEAL_GOLD.dark} 100%)`,
        color: muted ? "#6b5c8f" : SEAL_GOLD.ink,
        border: muted ? `1px dashed ${SEAL_GOLD.line}` : undefined,
        fontFamily: "Cairo, sans-serif",
        boxShadow: muted ? "none" : "0 6px 22px rgba(212,175,55,.4), inset 0 0 0 4px rgba(255,255,255,.15)",
        transform: `rotate(${rotate}deg)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function StreakBeads({
  dates, filled, size = 16, titleOf,
}: { dates: string[]; filled: Set<string>; size?: number; titleOf?: (date: string) => string }) {
  return (
    <div className="flex gap-1.5 items-center">
      {dates.map((date) => {
        const on = filled.has(date);
        return (
          <div
            key={date}
            title={titleOf?.(date) ?? date}
            className="rounded-full border transition-all duration-300"
            style={{
              width: size,
              height: size,
              background: on ? `radial-gradient(circle at 35% 30%, ${SEAL_GOLD.light}, ${SEAL_GOLD.base} 70%)` : SEAL_GOLD.track,
              borderColor: on ? SEAL_GOLD.base : SEAL_GOLD.line,
              boxShadow: on ? "0 0 10px rgba(212,175,55,.55)" : "none",
            }}
          />
        );
      })}
    </div>
  );
}
