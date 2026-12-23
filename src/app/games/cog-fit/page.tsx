import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { CogFitGame } from "./CogFitGame";

const meta = getGameBySlug("cog-fit");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Cog Fit"} | ai-game`,
  description: meta?.description,
};

export default function CogFitPage() {
  return <CogFitGame />;
}
