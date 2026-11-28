import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { FlockCallGame } from "./FlockCallGame";

const meta = getGameBySlug("flock-call");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Flock Call"} | ai-game`,
  description: meta?.description,
};

export default function FlockCallPage() {
  return <FlockCallGame />;
}
