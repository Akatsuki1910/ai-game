import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { AmaDiveGame } from "./AmaDiveGame";

const meta = getGameBySlug("ama-dive");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Ama Dive"} | ai-game`,
  description: meta?.description,
};

export default function AmaDivePage() {
  return <AmaDiveGame />;
}
