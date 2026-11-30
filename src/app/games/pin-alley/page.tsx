import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { PinAlleyGame } from "./PinAlleyGame";

const meta = getGameBySlug("pin-alley");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Pin Alley"} | ai-game`,
  description: meta?.description,
};

export default function PinAlleyPage() {
  return <PinAlleyGame />;
}
