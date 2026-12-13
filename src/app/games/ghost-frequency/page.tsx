import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { GhostFrequencyGame } from "./GhostFrequencyGame";

const meta = getGameBySlug("ghost-frequency");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Ghost Frequency"} | ai-game`,
  description: meta?.description,
};

export default function GhostFrequencyPage() {
  return <GhostFrequencyGame />;
}
