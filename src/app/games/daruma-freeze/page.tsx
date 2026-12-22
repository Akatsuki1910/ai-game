import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { DarumaFreezeGame } from "./DarumaFreezeGame";

const meta = getGameBySlug("daruma-freeze");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Daruma Freeze"} | ai-game`,
  description: meta?.description,
};

export default function DarumaFreezePage() {
  return <DarumaFreezeGame />;
}
