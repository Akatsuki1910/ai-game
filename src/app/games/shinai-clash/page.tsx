import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { ShinaiClashGame } from "./ShinaiClashGame";

const meta = getGameBySlug("shinai-clash");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Shinai Clash"} | ai-game`,
  description: meta?.description,
};

export default function ShinaiClashPage() {
  return <ShinaiClashGame />;
}
