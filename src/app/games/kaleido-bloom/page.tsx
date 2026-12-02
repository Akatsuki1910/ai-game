import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { KaleidoBloomGame } from "./KaleidoBloomGame";

const meta = getGameBySlug("kaleido-bloom");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Kaleido Bloom"} | ai-game`,
  description: meta?.description,
};

export default function KaleidoBloomPage() {
  return <KaleidoBloomGame />;
}
