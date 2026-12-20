import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { BonsaiWireGame } from "./BonsaiWireGame";

const meta = getGameBySlug("bonsai-wire");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Bonsai Wire"} | ai-game`,
  description: meta?.description,
};

export default function BonsaiWirePage() {
  return <BonsaiWireGame />;
}
