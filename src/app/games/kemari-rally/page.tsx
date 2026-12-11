import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { KemariRallyGame } from "./KemariRallyGame";

const meta = getGameBySlug("kemari-rally");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Kemari Rally"} | ai-game`,
  description: meta?.description,
};

export default function KemariRallyPage() {
  return <KemariRallyGame />;
}
