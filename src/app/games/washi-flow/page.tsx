import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { WashiFlowGame } from "./WashiFlowGame";

const meta = getGameBySlug("washi-flow");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Washi Flow"} | ai-game`,
  description: meta?.description,
};

export default function WashiFlowPage() {
  return <WashiFlowGame />;
}
