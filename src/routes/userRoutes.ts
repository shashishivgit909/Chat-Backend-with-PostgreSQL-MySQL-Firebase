import { Router } from 'express';
import type { UserController } from '../controllers/userController';
import { asyncHandler } from '../middleware/validate';

export function createUserRouter(controller: UserController): Router {
  const router = Router();

  // 6. List User Chats
  router.get('/:userId/chats', asyncHandler(controller.listUserChats));

  // Supplementary: User management in PostgreSQL
  router.post('/', asyncHandler(controller.upsertUser));
  router.get('/:userId', asyncHandler(controller.getUser));

  return router;
}

