import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { KnotUntangleGame } from "./KnotUntangleGame";

const meta = getGameBySlug("knot-untangle");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Knot Untangle"} | ai-game`,
  description: meta?.description,
};

export default function KnotUntanglePage() {
  return <KnotUntangleGame />;
}
