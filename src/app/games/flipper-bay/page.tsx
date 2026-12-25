import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { FlipperBayGame } from "./FlipperBayGame";

const meta = getGameBySlug("flipper-bay");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Flipper Bay"} | ai-game`,
  description: meta?.description,
};

export default function FlipperBayPage() {
  return <FlipperBayGame />;
}
