import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { TeeterSpireGame } from "./TeeterSpireGame";

const meta = getGameBySlug("teeter-spire");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Teeter Spire"} | ai-game`,
  description: meta?.description,
};

export default function TeeterSpirePage() {
  return <TeeterSpireGame />;
}
