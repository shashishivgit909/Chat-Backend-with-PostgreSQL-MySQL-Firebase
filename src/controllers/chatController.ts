import type { Request, Response } from 'express';
import { parseOrThrow } from '../middleware/validate';
import type { ChatService } from '../services/chatService';
import {
  chatIdParamSchema,
  createChatBodySchema,
  getMessagesQuerySchema,
  markMessageReadBodySchema,
  markMessageReadParamsSchema,
  sendMessageBodySchema,
  updateLastSeenBodySchema,
} from '../validation/schemas';

export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  createOrGetChat = async (req: Request, res: Response): Promise<void> => {
    const { userAId, userBId } = parseOrThrow(createChatBodySchema, req.body);
    const result = await this.chatService.createOrGetChat(userAId, userBId);
    res.status(result.created ? 201 : 200).json(result);
  };

  sendMessage = async (req: Request, res: Response): Promise<void> => {
    const { chatId } = parseOrThrow(chatIdParamSchema, req.params);
    const { senderId, text } = parseOrThrow(sendMessageBodySchema, req.body);
    const message = await this.chatService.sendMessage(chatId, senderId, text);
    res.status(201).json(message);
  };

  getMessages = async (req: Request, res: Response): Promise<void> => {
    const { chatId } = parseOrThrow(chatIdParamSchema, req.params);
    const query = parseOrThrow(getMessagesQuerySchema, req.query);
    const messages = await this.chatService.getMessages(chatId, query);
    res.status(200).json({
      chatId,
      count: messages.length,
      messages,
    });
  };

  markMessageRead = async (req: Request, res: Response): Promise<void> => {
    const { chatId, messageId } = parseOrThrow(markMessageReadParamsSchema, req.params);
    const { userId } = parseOrThrow(markMessageReadBodySchema, req.body);
    const receipt = await this.chatService.markMessageRead(chatId, messageId, userId);
    res.status(200).json(receipt);
  };

  updateLastSeen = async (req: Request, res: Response): Promise<void> => {
    const { chatId } = parseOrThrow(chatIdParamSchema, req.params);
    const { userId, messageId } = parseOrThrow(updateLastSeenBodySchema, req.body);
    const lastSeen = await this.chatService.updateLastSeen(chatId, userId, messageId);
    res.status(200).json(lastSeen);
  };

  getLastSeen = async (req: Request, res: Response): Promise<void> => {
    const { chatId } = parseOrThrow(chatIdParamSchema, req.params);
    const lastSeen = await this.chatService.getLastSeenByChat(chatId);
    res.status(200).json({
      chatId,
      lastSeen,
    });
  };
}

