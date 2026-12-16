import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { TakoyakiFlipGame } from "./TakoyakiFlipGame";

const meta = getGameBySlug("takoyaki-flip");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Takoyaki Flip"} | ai-game`,
  description: meta?.description,
};

export default function TakoyakiFlipPage() {
  return <TakoyakiFlipGame />;
}
