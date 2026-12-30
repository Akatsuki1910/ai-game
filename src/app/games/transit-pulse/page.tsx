import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { TransitPulseGame } from "./TransitPulseGame";

const meta = getGameBySlug("transit-pulse");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Transit Pulse"} | ai-game`,
  description: meta?.description,
};

export default function TransitPulsePage() {
  return <TransitPulseGame />;
}
