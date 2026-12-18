import { z } from 'zod';

const idSchema = (fieldName: string) =>
  z
    .string({ required_error: `${fieldName} is required` })
    .trim()
    .min(1, `${fieldName} must not be empty`)
    .max(128, `${fieldName} must be at most 128 characters`);

const uuidSchema = (fieldName: string) =>
  z
    .string({ required_error: `${fieldName} is required` })
    .uuid(`${fieldName} must be a valid UUID`);

export const createChatBodySchema = z
  .object({
    userAId: idSchema('userAId'),
    userBId: idSchema('userBId'),
  })
  .refine((data) => data.userAId !== data.userBId, {
    message: 'userAId and userBId must be different for a 1:1 chat',
    path: ['userBId'],
  });

export const chatIdParamSchema = z.object({
  chatId: uuidSchema('chatId'),
});

export const sendMessageBodySchema = z.object({
  senderId: idSchema('senderId'),
  text: z
    .string({ required_error: 'text is required' })
    .trim()
    .min(1, 'text must not be empty')
    .max(4000, 'text must be at most 4000 characters'),
});

export const getMessagesQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int('limit must be an integer')
    .min(1, 'limit must be at least 1')
    .max(100, 'limit must be at most 100')
    .default(50),
  order: z.enum(['asc', 'desc']).default('asc'),
});

export const markMessageReadParamsSchema = z.object({
  chatId: uuidSchema('chatId'),
  messageId: idSchema('messageId'),
});

export const markMessageReadBodySchema = z.object({
  userId: idSchema('userId'),
});

export const updateLastSeenBodySchema = z.object({
  userId: idSchema('userId'),
  messageId: idSchema('messageId'),
});

export const userIdParamSchema = z.object({
  userId: idSchema('userId'),
});

export const upsertUserBodySchema = z.object({
  id: idSchema('id'),
  name: z.string().trim().min(1).max(255).optional(),
  email: z.string().trim().email('email must be valid').max(255).optional(),
});

export type CreateChatBody = z.infer<typeof createChatBodySchema>;
export type ChatIdParam = z.infer<typeof chatIdParamSchema>;
export type SendMessageBody = z.infer<typeof sendMessageBodySchema>;
export type GetMessagesQuery = z.infer<typeof getMessagesQuerySchema>;
export type MarkMessageReadParams = z.infer<typeof markMessageReadParamsSchema>;
export type MarkMessageReadBody = z.infer<typeof markMessageReadBodySchema>;
export type UpdateLastSeenBody = z.infer<typeof updateLastSeenBodySchema>;
export type UserIdParam = z.infer<typeof userIdParamSchema>;
export type UpsertUserBody = z.infer<typeof upsertUserBodySchema>;

