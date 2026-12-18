import type { Request, Response } from 'express';
import { parseOrThrow } from '../middleware/validate';
import type { ChatService } from '../services/chatService';
import { upsertUserBodySchema, userIdParamSchema } from '../validation/schemas';

export class UserController {
  constructor(private readonly chatService: ChatService) {}

  listUserChats = async (req: Request, res: Response): Promise<void> => {
    const { userId } = parseOrThrow(userIdParamSchema, req.params);
    const chats = await this.chatService.listUserChats(userId);
    res.status(200).json({
      userId,
      chats,
    });
  };

  upsertUser = async (req: Request, res: Response): Promise<void> => {
    const body = parseOrThrow(upsertUserBodySchema, req.body);
    const user = await this.chatService.upsertUser(body);
    res.status(201).json(user);
  };

  getUser = async (req: Request, res: Response): Promise<void> => {
    const { userId } = parseOrThrow(userIdParamSchema, req.params);
    const user = await this.chatService.getUserById(userId);
    res.status(200).json(user);
  };
}

