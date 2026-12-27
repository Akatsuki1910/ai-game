import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { FlickRushGame } from "./FlickRushGame";

const meta = getGameBySlug("flick-rush");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Flick Rush"} | ai-game`,
  description: meta?.description,
};

export default function FlickRushPage() {
  return <FlickRushGame />;
}
