import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { PlankMazeGame } from "./PlankMazeGame";

const meta = getGameBySlug("plank-maze");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Plank Maze"} | ai-game`,
  description: meta?.description,
};

export default function PlankMazePage() {
  return <PlankMazeGame />;
}
