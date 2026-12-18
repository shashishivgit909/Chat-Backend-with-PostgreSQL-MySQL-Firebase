import { ForbiddenError, NotFoundError } from '../middleware/errorHandler';
import type {
  MessageRepository,
  RelationalChatRepository,
} from '../repositories/interfaces';
import type {
  ChatRecord,
  CreateOrGetChatResult,
  GetMessagesOptions,
  LastSeenRecord,
  MarkMessageReadResult,
  MessageRecord,
  UpsertUserInput,
  UserRecord,
} from '../types/chat';

export interface ChatServiceOptions {
  readonly autoCreateUsers: boolean;
}

export class ChatService {
  constructor(
    private readonly chatRepo: RelationalChatRepository,
    private readonly messageRepo: MessageRepository,
    private readonly options: ChatServiceOptions,
  ) {}

  async upsertUser(input: UpsertUserInput): Promise<UserRecord> {
    return this.chatRepo.upsertUser(input);
  }

  async getUserById(userId: string): Promise<UserRecord> {
    const user = await this.chatRepo.getUserById(userId);
    if (!user) {
      throw new NotFoundError(`User '${userId}' not found`);
    }
    return user;
  }

  async createOrGetChat(userAId: string, userBId: string): Promise<CreateOrGetChatResult> {
    return this.chatRepo.createOrGetDirectChat(
      userAId,
      userBId,
      this.options.autoCreateUsers,
    );
  }

  async sendMessage(
    chatId: string,
    senderId: string,
    text: string,
  ): Promise<MessageRecord> {
    await this.assertChatAndMembership(chatId, senderId);
    const message = await this.messageRepo.createMessage(chatId, senderId, text);
    await this.chatRepo.touchChatUpdatedAt(chatId);
    return message;
  }

  async getMessages(
    chatId: string,
    options: GetMessagesOptions,
  ): Promise<MessageRecord[]> {
    await this.assertChatExists(chatId);
    return this.messageRepo.getMessages(chatId, options);
  }

  async markMessageRead(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<MarkMessageReadResult> {
    await this.assertChatAndMembership(chatId, userId);

    const receipt = await this.messageRepo.markMessageRead(chatId, messageId, userId);
    if (!receipt) {
      throw new NotFoundError(
        `Message '${messageId}' not found in chat '${chatId}'`,
      );
    }
    return receipt;
  }

  async updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
  ): Promise<LastSeenRecord> {
    await this.assertChatAndMembership(chatId, userId);

    const message = await this.messageRepo.getMessageById(chatId, messageId);
    if (!message) {
      throw new NotFoundError(
        `Message '${messageId}' not found in chat '${chatId}'`,
      );
    }

    return this.messageRepo.updateLastSeen(chatId, userId, messageId, message.timestamp);
  }

  async getLastSeenByChat(chatId: string): Promise<LastSeenRecord[]> {
    await this.assertChatExists(chatId);
    return this.messageRepo.getLastSeenByChat(chatId);
  }

  async listUserChats(userId: string): Promise<ChatRecord[]> {
    return this.chatRepo.listUserChats(userId);
  }

  private async assertChatExists(chatId: string): Promise<void> {
    const chat = await this.chatRepo.getChatById(chatId);
    if (!chat) {
      throw new NotFoundError(`Chat '${chatId}' not found`);
    }
  }

  private async assertChatAndMembership(chatId: string, userId: string): Promise<void> {
    const chat = await this.chatRepo.getChatById(chatId);
    if (!chat) {
      throw new NotFoundError(`Chat '${chatId}' not found`);
    }
    if (!chat.memberIds.includes(userId)) {
      throw new ForbiddenError(
        `User '${userId}' is not a member of chat '${chatId}'`,
      );
    }
  }
}

