import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { ResonancePlateGame } from "./ResonancePlateGame";

const meta = getGameBySlug("resonance-plate");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Resonance Plate"} | ai-game`,
  description: meta?.description,
};

export default function ResonancePlatePage() {
  return <ResonancePlateGame />;
}
