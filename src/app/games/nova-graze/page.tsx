import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { NovaGrazeGame } from "./NovaGrazeGame";

const meta = getGameBySlug("nova-graze");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Nova Graze"} | ai-game`,
  description: meta?.description,
};

export default function NovaGrazePage() {
  return <NovaGrazeGame />;
}
