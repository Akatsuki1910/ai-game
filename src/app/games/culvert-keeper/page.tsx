import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { CulvertKeeperGame } from "./CulvertKeeperGame";

const meta = getGameBySlug("culvert-keeper");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Culvert Keeper"} | ai-game`,
  description: meta?.description,
};

export default function CulvertKeeperPage() {
  return <CulvertKeeperGame />;
}
