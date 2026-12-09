import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { OutpostSiegeGame } from "./OutpostSiegeGame";

const meta = getGameBySlug("outpost-siege");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Outpost Siege"} | ai-game`,
  description: meta?.description,
};

export default function OutpostSiegePage() {
  return <OutpostSiegeGame />;
}
