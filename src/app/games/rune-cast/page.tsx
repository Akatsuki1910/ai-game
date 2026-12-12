import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { RuneCastGame } from "./RuneCastGame";

const meta = getGameBySlug("rune-cast");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Rune Cast"} | ai-game`,
  description: meta?.description,
};

export default function RuneCastPage() {
  return <RuneCastGame />;
}
