import { z } from "zod";
import { safeUrlSchema } from "./model.js";

const line = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .regex(/^[^\p{Cc}]+$/u);
export const reference = safeUrlSchema.refine((s) => {
  if (!URL.canParse(s)) return false;
  const url = new URL(s);
  return (
    /^https:\/\//.test(s) &&
    !/[\s<>\\]/.test(s) &&
    !url.search &&
    !/(token|password|signature|secret|key)=/i.test(url.hash)
  );
}, "clean_https_link_required");
const local = line(500).regex(/^(?:(?:~|[\w.-]+:)?\/(?!\/))[^?#<>]+$/);
export const ticketSchema = z
  .object({
    notes: z.string().max(8000).default(""),
    skill: z
      .string()
      .max(220)
      .regex(/^[\p{L}\p{N}_. ·:@()+/\-]*$/u)
      .default(""),
    instruction: z.string().max(3000).default(""),
    tests: z
      .array(
        z
          .object({
            title: line(500),
            phase: z.enum(["local", "dev", "pre-dev", "staging", "acceptance"]),
            result: z.enum(["pending", "passed", "failed"]),
          })
          .strict(),
      )
      .max(60)
      .default([]),
    evidence: z
      .array(z.union([reference, local]))
      .max(30)
      .default([]),
    sessions: z
      .array(z.object({ name: line(100), url: z.union([reference, local]) }).strict())
      .max(12)
      .default([]),
  })
  .strict()
  .refine((value) => Buffer.byteLength(JSON.stringify(value)) <= 48000, "ticket_too_large");
export type TicketBrief = z.output<typeof ticketSchema>;
export const ticketUpdate = z
  .object({
    expectedVersion: z.number().int().positive(),
    parentId: z.uuid().nullable().optional(),
    epic: z.boolean(),
    brief: ticketSchema,
  })
  .strict();
export const issueTree = z
  .array(
    z
      .object({
        number: z.number().int().positive(),
        parent: z.number().int().positive().nullable(),
        title: line(500),
        closed: z.boolean(),
        epic: z.boolean(),
        brief: ticketSchema,
      })
      .strict(),
  )
  .min(1)
  .max(500);
export type IssueNode = z.input<typeof issueTree>[number];
