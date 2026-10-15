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
export const confirmedClaimSchema = z.object({ id: z.uuid(), offerId: z.uuid(), referenceCode: z.uuid(), confirmedAt: z.iso.datetime() });
export type ConfirmedClaim = z.infer<typeof confirmedClaimSchema>;
export const admissionSnapshotSchema = z.object({
  serverNow: z.iso.datetime(), soldOut: z.boolean(),
  offer: z.object({ id: z.uuid(), status: z.enum(["active", "claimed", "expired"]), expiresAt: z.iso.datetime() }).nullable(),
  claim: confirmedClaimSchema.nullable(),
});
export type AdmissionSnapshot = z.infer<typeof admissionSnapshotSchema>;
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
  admission?: AdmissionSnapshot;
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
  admission: admissionSnapshotSchema.optional(),
}).refine(value => (value.entry === null) === (value.waitingAhead === null))
  .refine(value => !value.admission || (value.entry !== null || (!value.admission.offer && !value.admission.claim)))
  .refine(value => !value.admission?.claim || (value.admission.claim.offerId === value.admission.offer?.id && value.entry?.status === "confirmed"));
