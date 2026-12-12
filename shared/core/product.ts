import { z } from 'zod';

export const destinations = ['Today', 'Conversations', 'Ask', 'Memory', 'Insights'] as const;
export const activeModules = ['memory', 'meetings', 'projects', 'assistant'] as const;
export const memoryKinds = ['fact','preference','event','person','relationship','decision','commitment','instruction','idea','project','knowledge','goal','lesson','issue'] as const;
export const evidenceSchema = z.object({partId:z.uuid(),quote:z.string().trim().min(3).max(2000),timestamp:z.string().datetime({offset:true}).optional()}).strict();
export const insightSchema = z.object({
  title:z.string().trim().min(1).max(140), type:z.enum(['meeting','call','lecture','conversation','other']),
  summary:z.string().max(12000), purpose:z.string().max(2000).default(''),
  keyPoints:z.array(z.string().max(1000)).max(40),
  decisions:z.array(z.object({text:z.string().max(2000),status:z.enum(['confirmed','proposed','changed']),evidence:evidenceSchema})).max(40),
  actionItems:z.array(z.object({task:z.string().max(300),owner:z.string().max(100).default(''),due:z.string().max(100).default(''),evidence:evidenceSchema})).max(40),
  memories:z.array(z.object({kind:z.enum(memoryKinds),title:z.string().max(200),content:z.string().max(5000),entities:z.array(z.string().max(120)).max(20).default([]),evidence:evidenceSchema})).max(40),
  participants:z.array(z.string().max(100)).max(30),topics:z.array(z.string().max(100)).max(20),
  risks:z.array(z.string().max(1000)).max(20).default([]),openQuestions:z.array(z.string().max(1000)).max(30),
  followUpDraft:z.string().max(10000).default(''),
}).strict();
export type ConversationInsight = z.infer<typeof insightSchema>;
export const goalDetailsSchema=z.object({
 category:z.string().max(100).default(''),baseline:z.number().finite().nullable().default(null),target:z.number().finite().nullable().default(null),current:z.number().finite().nullable().default(null),unit:z.string().max(60).default(''),verifiedAt:z.string().datetime({offset:true}).nullable().default(null),measurementNote:z.string().max(2000).default(''),
 progress:z.string().max(2000).default(''),obstacles:z.string().max(5000).default(''),nextAction:z.string().max(2000).default(''),conversationIds:z.array(z.uuid()).max(100).default([]),decisionIds:z.array(z.uuid()).max(100).default([]),
}).strict().refine(v=>v.current===null||!!v.verifiedAt,'A current measurement needs a verification date.');
export const jobFailureSchema=z.object({leaseToken:z.uuid(),reason:z.enum(['authorization','usage_limit','offline','restricted','invalid_output','interrupted']),retryAfterSeconds:z.number().int().min(30).max(86400).optional()}).strict();
