import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { BuzzerBeaterGame } from "./BuzzerBeaterGame";

const meta = getGameBySlug("buzzer-beater");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Buzzer Beater"} | ai-game`,
  description: meta?.description,
};

export default function BuzzerBeaterPage() {
  return <BuzzerBeaterGame />;
}
