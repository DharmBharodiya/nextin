import { z } from "zod";

export const queueSlugSchema = z.string().min(1).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const queueJoinSchema = z.object({}).strict();

export type VisitorQueueEntry = {
  id: string;
  entryNumber: number;
  status: "waiting";
  joinedAt: string;
};
export type QueueCounts = { total: number; waiting: number };
export type QueueSnapshot = {
  drop: {
    slug: string;
    title: string;
    capacity: number;
    startsAt: string;
    status: "scheduled" | "live" | "paused" | "ended";
    visualTheme: "minimal" | "editorial" | "poster";
  };
  canJoin: boolean;
  entry: VisitorQueueEntry | null;
  waitingAhead: number | null;
};
