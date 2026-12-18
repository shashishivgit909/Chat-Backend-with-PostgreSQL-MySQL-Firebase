import {
  FieldPath,
  Timestamp,
  type CollectionReference,
  type DocumentData,
  type Firestore,
} from 'firebase-admin/firestore';
import type {
  GetMessagesOptions,
  LastSeenRecord,
  MarkMessageReadResult,
  MessageRecord,
} from '../types/chat';
import type { MessageRepository } from './interfaces';

interface FirestoreMessageDoc {
  chatId: string;
  senderId: string;
  text: string;
  createdAt: Timestamp;
  readBy?: Record<string, Timestamp>;
}

interface FirestoreLastSeenDoc {
  chatId: string;
  userId: string;
  messageId: string;
  messageTimestamp: Timestamp;
  updatedAt: Timestamp;
}

function timestampToIso(ts: Timestamp): string {
  return ts.toDate().toISOString();
}

function mapReadBy(raw?: Record<string, Timestamp>): Record<string, string> {
  if (!raw) {
    return {};
  }
  const mapped: Record<string, string> = {};
  for (const [userId, ts] of Object.entries(raw)) {
    mapped[userId] = timestampToIso(ts);
  }
  return mapped;
}

function mapMessageDoc(messageId: string, data: FirestoreMessageDoc): MessageRecord {
  return {
    messageId,
    chatId: data.chatId,
    senderId: data.senderId,
    text: data.text,
    timestamp: timestampToIso(data.createdAt),
    readBy: mapReadBy(data.readBy),
  };
}

function mapLastSeenDoc(data: FirestoreLastSeenDoc): LastSeenRecord {
  return {
    chatId: data.chatId,
    userId: data.userId,
    messageId: data.messageId,
    messageTimestamp: timestampToIso(data.messageTimestamp),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export class FirestoreMessageRepository implements MessageRepository {
  constructor(private readonly firestore: Firestore) {}

  private messagesCollection(chatId: string): CollectionReference<DocumentData> {
    return this.firestore.collection('chats').doc(chatId).collection('messages');
  }

  private lastSeenCollection(chatId: string): CollectionReference<DocumentData> {
    return this.firestore.collection('chats').doc(chatId).collection('lastSeen');
  }

  async createMessage(
    chatId: string,
    senderId: string,
    text: string,
  ): Promise<MessageRecord> {
    const docRef = this.messagesCollection(chatId).doc();
    const now = Timestamp.now();

    const doc: FirestoreMessageDoc = {
      chatId,
      senderId,
      text,
      createdAt: now,
      readBy: {},
    };

    await docRef.set(doc);
    return mapMessageDoc(docRef.id, doc);
  }

  async getMessages(
    chatId: string,
    options: GetMessagesOptions,
  ): Promise<MessageRecord[]> {
    const snapshot = await this.messagesCollection(chatId)
      .orderBy('createdAt', 'desc')
      .limit(options.limit)
      .get();

    const messages = snapshot.docs.map((doc) =>
      mapMessageDoc(doc.id, doc.data() as FirestoreMessageDoc),
    );

    if (options.order === 'asc') {
      messages.reverse();
    }

    return messages;
  }

  async getMessageById(chatId: string, messageId: string): Promise<MessageRecord | null> {
    const snap = await this.messagesCollection(chatId).doc(messageId).get();
    if (!snap.exists) {
      return null;
    }
    return mapMessageDoc(snap.id, snap.data() as FirestoreMessageDoc);
  }

  async markMessageRead(
    chatId: string,
    messageId: string,
    userId: string,
  ): Promise<MarkMessageReadResult | null> {
    const docRef = this.messagesCollection(chatId).doc(messageId);

    return this.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        return null;
      }

      const data = snap.data() as FirestoreMessageDoc;
      const existingReadAt = data.readBy?.[userId];
      const readAtTs = existingReadAt ?? Timestamp.now();

      if (!existingReadAt) {
        tx.update(docRef, new FieldPath('readBy', userId), readAtTs);
      }

      const updatedReadBy = mapReadBy(data.readBy);
      updatedReadBy[userId] = timestampToIso(readAtTs);

      return {
        chatId,
        messageId,
        userId,
        readAt: timestampToIso(readAtTs),
        readBy: updatedReadBy,
      };
    });
  }

  async updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
    messageTimestamp: string,
  ): Promise<LastSeenRecord> {
    const docRef = this.lastSeenCollection(chatId).doc(userId);
    const now = Timestamp.now();
    const msgTs = Timestamp.fromDate(new Date(messageTimestamp));

    const doc: FirestoreLastSeenDoc = {
      chatId,
      userId,
      messageId,
      messageTimestamp: msgTs,
      updatedAt: now,
    };

    await docRef.set(doc, { merge: true });
    return mapLastSeenDoc(doc);
  }

  async getLastSeenByChat(chatId: string): Promise<LastSeenRecord[]> {
    const snapshot = await this.lastSeenCollection(chatId).get();
    return snapshot.docs.map((doc) => mapLastSeenDoc(doc.data() as FirestoreLastSeenDoc));
  }
}

