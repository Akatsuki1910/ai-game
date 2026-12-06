import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { JunctionCallGame } from "./JunctionCallGame";

const meta = getGameBySlug("junction-call");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Junction Call"} | ai-game`,
  description: meta?.description,
};

export default function JunctionCallPage() {
  return <JunctionCallGame />;
}
