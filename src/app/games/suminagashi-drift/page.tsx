import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { SuminagashiDriftGame } from "./SuminagashiDriftGame";

const meta = getGameBySlug("suminagashi-drift");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Suminagashi Drift"} | ai-game`,
  description: meta?.description,
};

export default function SuminagashiDriftPage() {
  return <SuminagashiDriftGame />;
}
