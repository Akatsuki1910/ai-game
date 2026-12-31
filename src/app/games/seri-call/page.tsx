import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { SeriCallGame } from "./SeriCallGame";

const meta = getGameBySlug("seri-call");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Seri Call"} | ai-game`,
  description: meta?.description,
};

export default function SeriCallPage() {
  return <SeriCallGame />;
}
