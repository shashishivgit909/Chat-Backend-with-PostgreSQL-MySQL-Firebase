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

export interface RelationalChatRepository {
  upsertUser(input: UpsertUserInput): Promise<UserRecord>;
  getUserById(userId: string): Promise<UserRecord | null>;
  createOrGetDirectChat(
    userAId: string,
    userBId: string,
    autoCreateUsers: boolean,
  ): Promise<CreateOrGetChatResult>;
  getChatById(chatId: string): Promise<ChatRecord | null>;
  isChatMember(chatId: string, userId: string): Promise<boolean>;
  touchChatUpdatedAt(chatId: string): Promise<void>;
  listUserChats(userId: string): Promise<ChatRecord[]>;
}

export interface MessageRepository {
  createMessage(chatId: string, senderId: string, text: string): Promise<MessageRecord>;
  getMessages(chatId: string, options: GetMessagesOptions): Promise<MessageRecord[]>;
  getMessageById(chatId: string, messageId: string): Promise<MessageRecord | null>;
  markMessageRead(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<MarkMessageReadResult | null>;
  updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
    messageTimestamp: string,
  ): Promise<LastSeenRecord>;
  getLastSeenByChat(chatId: string): Promise<LastSeenRecord[]>;
}

