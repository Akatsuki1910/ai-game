import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { FukuwaraiFlashGame } from "./FukuwaraiFlashGame";

const meta = getGameBySlug("fukuwarai-flash");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Fukuwarai Flash"} | ai-game`,
  description: meta?.description,
};

export default function FukuwaraiFlashPage() {
  return <FukuwaraiFlashGame />;
}
