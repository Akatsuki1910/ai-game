import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { VertPumpGame } from "./VertPumpGame";

const meta = getGameBySlug("vert-pump");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Vert Pump"} | ai-game`,
  description: meta?.description,
};

export default function VertPumpPage() {
  return <VertPumpGame />;
}
