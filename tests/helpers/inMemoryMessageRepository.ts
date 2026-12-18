import crypto from 'node:crypto';
import type { MessageRepository } from '../../src/repositories/interfaces';
import type {
  GetMessagesOptions,
  LastSeenRecord,
  MarkMessageReadResult,
  MessageRecord,
} from '../../src/types/chat';

interface StoredMessage {
  messageId: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAtMs: number;
  readBy: Record<string, string>;
}

export class InMemoryMessageRepository implements MessageRepository {
  private readonly messagesByChat = new Map<string, StoredMessage[]>();
  private readonly lastSeenByChat = new Map<string, Map<string, LastSeenRecord>>();
  private clockMs = Date.parse('2026-01-01T00:00:00.000Z');

  private nextTimestamp(): { ms: number; iso: string } {
    this.clockMs += 1000;
    return {
      ms: this.clockMs,
      iso: new Date(this.clockMs).toISOString(),
    };
  }

  async createMessage(
    chatId: string,
    senderId: string,
    text: string,
  ): Promise<MessageRecord> {
    const { ms } = this.nextTimestamp();
    const stored: StoredMessage = {
      messageId: crypto.randomUUID(),
      chatId,
      senderId,
      text,
      createdAtMs: ms,
      readBy: {},
    };

    const list = this.messagesByChat.get(chatId) ?? [];
    list.push(stored);
    this.messagesByChat.set(chatId, list);

    return this.toRecord(stored);
  }

  async getMessages(
    chatId: string,
    options: GetMessagesOptions,
  ): Promise<MessageRecord[]> {
    const list = [...(this.messagesByChat.get(chatId) ?? [])];
    list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    const sliced = list.slice(0, options.limit);
    if (options.order === 'asc') {
      sliced.reverse();
    }
    return sliced.map((msg) => this.toRecord(msg));
  }

  async getMessageById(chatId: string, messageId: string): Promise<MessageRecord | null> {
    const list = this.messagesByChat.get(chatId) ?? [];
    const found = list.find((m) => m.messageId === messageId);
    return found ? this.toRecord(found) : null;
  }

  async markMessageRead(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<MarkMessageReadResult | null> {
    const list = this.messagesByChat.get(chatId) ?? [];
    const found = list.find((m) => m.messageId === messageId);
    if (!found) {
      return null;
    }

    const existing = found.readBy[userId];
    const readAt = existing ?? this.nextTimestamp().iso;
    found.readBy[userId] = readAt;

    return {
      chatId,
      messageId,
      userId,
      readAt,
      readBy: { ...found.readBy },
    };
  }

  async updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
    messageTimestamp: string,
  ): Promise<LastSeenRecord> {
    const { iso } = this.nextTimestamp();
    const record: LastSeenRecord = {
      chatId,
      userId,
      messageId,
      messageTimestamp,
      updatedAt: iso,
    };

    let chatMap = this.lastSeenByChat.get(chatId);
    if (!chatMap) {
      chatMap = new Map<string, LastSeenRecord>();
      this.lastSeenByChat.set(chatId, chatMap);
    }
    chatMap.set(userId, record);

    return record;
  }

  async getLastSeenByChat(chatId: string): Promise<LastSeenRecord[]> {
    const chatMap = this.lastSeenByChat.get(chatId);
    return chatMap ? Array.from(chatMap.values()) : [];
  }

  private toRecord(stored: StoredMessage): MessageRecord {
    return {
      messageId: stored.messageId,
      chatId: stored.chatId,
      senderId: stored.senderId,
      text: stored.text,
      timestamp: new Date(stored.createdAtMs).toISOString(),
      readBy: { ...stored.readBy },
    };
  }
}

