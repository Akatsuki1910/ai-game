import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { HiveSmokeGame } from "./HiveSmokeGame";

const meta = getGameBySlug("hive-smoke");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Hive Smoke"} | ai-game`,
  description: meta?.description,
};

export default function HiveSmokePage() {
  return <HiveSmokeGame />;
}
