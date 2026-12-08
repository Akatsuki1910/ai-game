import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { HanabiBloomGame } from "./HanabiBloomGame";

const meta = getGameBySlug("hanabi-bloom");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Hanabi Bloom"} | ai-game`,
  description: meta?.description,
};

export default function HanabiBloomPage() {
  return <HanabiBloomGame />;
}
