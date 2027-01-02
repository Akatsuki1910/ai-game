import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { YukiCarveGame } from "./YukiCarveGame";

const meta = getGameBySlug("yuki-carve");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Yuki Carve"} | ai-game`,
  description: meta?.description,
};

export default function YukiCarvePage() {
  return <YukiCarveGame />;
}
