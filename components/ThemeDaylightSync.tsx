"use client";
import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { DAYLIGHT_EVENT, resolvedTheme } from "@/lib/theme-preference";

export default function ThemeDaylightSync() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const landing = [
      "/",
      "/sample",
      "/login",
      "/reset-password",
      "/about",
      "/pricing",
      "/help",
      "/contact",
      "/terms",
      "/privacy",
      "/methodology",
      "/risk",
      "/reliability",
      "/pace",
      "/portfolio-check",
      "/track-record",
      "/changelog",
    ].includes(pathname);
    const sync = () => {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem("auryn-product-theme");
      } catch {}
      const chosen =
        stored === "light" ||
        stored === "dark" ||
        stored === "system" ||
        stored === "daylight"
          ? stored
          : landing
            ? "light"
            : "dark";
      const theme = resolvedTheme(
        chosen,
        window.matchMedia("(prefers-color-scheme: dark)").matches,
      );
      const root = document.documentElement;
      root.dataset.theme = theme;
      root.style.colorScheme = theme;
      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((tag) => {
          tag.content = theme === "dark" ? "#080d18" : "#f7f7f5";
        });
    };
    sync();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "hidden") return;
      let saved: string | null = null;
      try {
        saved = localStorage.getItem("auryn-product-theme");
      } catch {}
      if (saved === "daylight") {
        const root = document.documentElement;
        const value = resolvedTheme("daylight", false);
        if (root.dataset.theme !== value) root.dataset.theme = value;
      }
      window.dispatchEvent(new Event(DAYLIGHT_EVENT));
    };
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return null;
}
