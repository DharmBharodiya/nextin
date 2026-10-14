import { z } from "zod";

export const queueSlugSchema = z.string().min(1).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const queueJoinSchema = z.object({}).strict();

export type VisitorQueueEntry = {
  id: string;
  entryNumber: number;
  status: "waiting" | "offered" | "confirmed" | "expired";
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

export const queueSnapshotSchema: z.ZodType<QueueSnapshot> = z.object({
  drop: z.object({
    slug: queueSlugSchema,
    title: z.string().min(1).max(120),
    capacity: z.number().int().positive(),
    startsAt: z.iso.datetime(),
    status: z.enum(["scheduled", "live", "paused", "ended"]),
    visualTheme: z.enum(["minimal", "editorial", "poster"]),
  }),
  canJoin: z.boolean(),
  entry: z.object({
    id: z.uuid(),
    entryNumber: z.number().int().positive(),
    status: z.enum(["waiting", "offered", "confirmed", "expired"]),
    joinedAt: z.iso.datetime(),
  }).nullable(),
  waitingAhead: z.number().int().nonnegative().nullable(),
}).refine(value => (value.entry === null) === (value.waitingAhead === null));
