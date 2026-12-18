export interface UserRecord {
  readonly id: string;
  readonly name: string | null;
  readonly email: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertUserInput {
  readonly id: string;
  readonly name?: string;
  readonly email?: string;
}

export interface ChatRecord {
  readonly chatId: string;
  readonly type: 'direct';
  readonly memberIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateOrGetChatResult {
  readonly chatId: string;
  readonly memberIds: readonly string[];
  readonly created: boolean;
  readonly createdAt: string;
}

export interface MessageRecord {
  readonly messageId: string;
  readonly chatId: string;
  readonly senderId: string;
  readonly text: string;
  readonly timestamp: string;
  readonly readBy: Readonly<Record<string, string>>;
}

export interface GetMessagesOptions {
  readonly limit: number;
  readonly order: 'asc' | 'desc';
}

export interface MarkMessageReadResult {
  readonly chatId: string;
  readonly messageId: string;
  readonly userId: string;
  readonly readAt: string;
  readonly readBy: Readonly<Record<string, string>>;
}

export interface LastSeenRecord {
  readonly chatId: string;
  readonly userId: string;
  readonly messageId: string;
  readonly messageTimestamp: string;
  readonly updatedAt: string;
}

