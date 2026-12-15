import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { MarionetteStringsGame } from "./MarionetteStringsGame";

const meta = getGameBySlug("marionette-strings");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Marionette Strings"} | ai-game`,
  description: meta?.description,
};

export default function MarionetteStringsPage() {
  return <MarionetteStringsGame />;
}
