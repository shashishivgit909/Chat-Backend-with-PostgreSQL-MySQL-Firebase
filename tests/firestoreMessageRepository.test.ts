import { FieldPath, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { describe, expect, it, jest } from '@jest/globals';
import { FirestoreMessageRepository } from '../src/repositories/firestoreMessageRepository';

interface MockDocRecord {
  id: string;
  data: Record<string, unknown>;
}

function createMockFirestore() {
  const store = new Map<string, MockDocRecord>();
  let idCounter = 1;

  const makeDocRef = (fullPath: string) => ({
    id: fullPath.split('/').pop() ?? 'doc',
    path: fullPath,
    set: jest.fn(async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      const existing = store.get(fullPath)?.data ?? {};
      store.set(fullPath, {
        id: fullPath.split('/').pop() ?? 'doc',
        data: opts?.merge ? { ...existing, ...data } : { ...data },
      });
    }),
    get: jest.fn(async () => {
      const rec = store.get(fullPath);
      return {
        id: fullPath.split('/').pop() ?? 'doc',
        exists: rec !== undefined,
        data: () => rec?.data,
      };
    }),
  });

  const makeCollectionRef = (collectionPath: string) => ({
    doc: (docId?: string) => {
      const id = docId ?? `msg_${idCounter++}`;
      return makeDocRef(`${collectionPath}/${id}`);
    },
    orderBy: (field: string, direction: 'asc' | 'desc') => ({
      limit: (limitCount: number) => ({
        get: jest.fn(async () => {
          const prefix = `${collectionPath}/`;
          const matching = Array.from(store.entries())
            .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
            .map(([, rec]) => rec);

          matching.sort((a, b) => {
            const aTs = (a.data[field] as Timestamp).toMillis();
            const bTs = (b.data[field] as Timestamp).toMillis();
            return direction === 'desc' ? bTs - aTs : aTs - bTs;
          });

          return {
            docs: matching.slice(0, limitCount).map((rec) => ({
              id: rec.id,
              data: () => rec.data,
            })),
          };
        }),
      }),
    }),
    get: jest.fn(async () => {
      const prefix = `${collectionPath}/`;
      const matching = Array.from(store.entries())
        .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
        .map(([, rec]) => rec);
      return {
        docs: matching.map((rec) => ({
          id: rec.id,
          data: () => rec.data,
        })),
      };
    }),
  });

  const firestore = {
    collection: (name: string) => ({
      doc: (chatId: string) => ({
        collection: (sub: string) => makeCollectionRef(`${name}/${chatId}/${sub}`),
      }),
    }),
    runTransaction: jest.fn(async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        get: async (docRef: ReturnType<typeof makeDocRef>) => docRef.get(),
        update: (
          docRef: ReturnType<typeof makeDocRef>,
          fieldOrPath: string | FieldPath,
          value: unknown,
        ) => {
          const rec = store.get(docRef.path);
          if (!rec) {
            throw new Error('Document not found');
          }
          if (fieldOrPath instanceof FieldPath) {
            const segments = (fieldOrPath as unknown as { _segments?: string[] })._segments;
            if (segments && segments.length === 2 && segments[0] === 'readBy') {
              const readBy = {
                ...((rec.data.readBy as Record<string, unknown> | undefined) ?? {}),
                [segments[1] as string]: value,
              };
              rec.data = { ...rec.data, readBy };
            }
          }
        },
      };
      return fn(tx);
    }),
  };

  return {
    firestore: firestore as unknown as Firestore,
    store,
  };
}

describe('FirestoreMessageRepository', () => {
  it('writes messages, marks read receipts using FieldPath, and updates lastSeen', async () => {
    const { firestore, store } = createMockFirestore();
    const repo = new FirestoreMessageRepository(firestore);

    const m1 = await repo.createMessage('chat-1', 'alice', 'First message');
    expect(m1.messageId).toBe('msg_1');
    expect(store.has('chats/chat-1/messages/msg_1')).toBe(true);

    const receipt = await repo.markMessageRead('chat-1', m1.messageId, 'bob.smith@example.com');
    expect(receipt).not.toBeNull();
    expect(receipt?.readBy['bob.smith@example.com']).toBeTruthy();

    const lastSeen = await repo.updateLastSeen(
      'chat-1',
      'bob.smith@example.com',
      m1.messageId,
      m1.timestamp,
    );
    expect(lastSeen.messageId).toBe(m1.messageId);
    expect(store.has('chats/chat-1/lastSeen/bob.smith@example.com')).toBe(true);

    const messages = await repo.getMessages('chat-1', { limit: 50, order: 'asc' });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.text).toBe('First message');
  });
});

