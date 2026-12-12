import { z } from 'zod';

export const destinations = ['Today', 'Conversations', 'Ask', 'Memory', 'Insights'] as const;
export const activeModules = ['memory', 'meetings', 'projects', 'assistant'] as const;
export const memoryAutomationSchema = z.object({
  state: z.enum(['paused','privacy','processing','waiting','ready']),
  pendingConversations: z.number().int().nonnegative(),
  savedMemories: z.number().int().nonnegative(),
  lastSavedAt: z.string().nullable(),
  recallEnabled: z.boolean(),
});
export type MemoryAutomation = z.infer<typeof memoryAutomationSchema>;
export const memoryAutomationCopy = {
  paused: {title:['Automatic memory is paused','الذاكرة التلقائية متوقفة'],body:['Saved memories stay on your server. Resume automatic analysis in Settings to remember new conversations.','تبقى الذكريات المحفوظة على خادمك. استأنف التحليل التلقائي في الإعدادات لتذكر المحادثات الجديدة.']},
  privacy: {title:['Waiting for privacy setup','بانتظار إعداد الخصوصية'],body:['Choose which conversations ChatGPT may process in Settings once. Useful memories are then saved automatically.','اختر مرة واحدة في الإعدادات المحادثات التي يمكن لـ ChatGPT معالجتها. بعدها تُحفظ الذكريات المفيدة تلقائيًا.']},
  processing: {title:['Saving memories automatically','جارٍ حفظ الذكريات تلقائيًا'],body:['Nexus is processing your conversations. Memories appear here with their sources, without adding or approving each one.','يعالج نيكسس محادثاتك. تظهر الذكريات هنا مع مصادرها دون الحاجة لإضافة أو تأكيد كل واحدة.']},
  waiting: {title:['Conversations waiting to be processed','محادثات بانتظار المعالجة'],body:['Nexus will save useful memories when processing resumes on your phone. No manual entry or approval is needed.','سيحفظ نيكسس الذكريات المفيدة عند استئناف المعالجة على هاتفك. لا حاجة للإدخال أو التأكيد اليدوي.']},
  ready: {title:['Automatic memory is on','الذاكرة التلقائية مفعّلة'],body:['Useful memories from authorized conversations are saved on your private server after processing. Nothing to add or approve.','تُحفظ الذكريات المفيدة من المحادثات المصرح بها على خادمك الخاص بعد المعالجة. لا حاجة لإضافة أو تأكيد أي شيء.']},
} as const;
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
