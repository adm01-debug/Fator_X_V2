import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// GUARD: sem este extend, o twMerge descarta a escala tipografica do projeto
// (text-meta, text-body-sm, ...) quando ela vem junto com uma cor.
const TAMANHOS = [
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

const SOMBRAS = ["nexus-sm", "nexus-md", "nexus-lg", "nexus-inner"] as const;

const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...TAMANHOS] }],
      shadow: [{ shadow: [...SOMBRAS] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
