import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Tamanhos de texto e sombras do sistema. Sem eles aqui, o merge descarta o
 * tamanho quando vem uma cor junto (`text-body-sm text-primary` saía 16 px) e
 * duas sombras `nexus-*` brigam entre si.
 */
const FONT_SIZES = [
  "meta",
  "caption",
  "body-sm",
  "body",
  "body-lg",
  "ui",
  "title-sm",
  "title",
  "title-lg",
  "hero",
  "hero-lg",
] as const;

const SHADOWS = ["nexus-sm", "nexus-md", "nexus-lg", "nexus-xl", "nexus-2xl"] as const;

export const tailwindMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...FONT_SIZES] }],
      shadow: [{ shadow: [...SHADOWS] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return tailwindMerge(clsx(inputs));
}
