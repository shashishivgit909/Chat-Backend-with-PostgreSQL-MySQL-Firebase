import { Router } from 'express';
import type { ChatController } from '../controllers/chatController';
import { asyncHandler } from '../middleware/validate';

export function createChatRouter(controller: ChatController): Router {
  const router = Router();

  // 1. Create or Get Chat
  router.post('/create', asyncHandler(controller.createOrGetChat));

  // 2. Send Message
  router.post('/:chatId/message/send', asyncHandler(controller.sendMessage));

  // 3. Get Messages
  router.get('/:chatId/messages', asyncHandler(controller.getMessages));

  // 4. Mark Message Read
  router.post(
    '/:chatId/message/:messageId/read',
    asyncHandler(controller.markMessageRead),
  );

  // 5. Update Last Seen Message
  router.post('/:chatId/lastseen', asyncHandler(controller.updateLastSeen));

  // Supplementary: Read Last Seen states for a chat
  router.get('/:chatId/lastseen', asyncHandler(controller.getLastSeen));

  return router;
}

