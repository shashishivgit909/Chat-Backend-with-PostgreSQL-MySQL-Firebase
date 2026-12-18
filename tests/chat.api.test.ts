import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createApp } from '../src/app';
import type { PostgresPoolLike } from '../src/db/postgres';
import { PostgresChatRepository } from '../src/repositories/postgresChatRepository';
import { ChatService } from '../src/services/chatService';
import { InMemoryMessageRepository } from './helpers/inMemoryMessageRepository';
import { createTestPostgresPool } from './helpers/pgMemPool';

describe('Chat Backend API (PostgreSQL + Firestore)', () => {
  let pool: PostgresPoolLike;
  let app: Express;
  let messageRepo: InMemoryMessageRepository;

  beforeEach(async () => {
    pool = await createTestPostgresPool();
    const chatRepo = new PostgresChatRepository(pool);
    messageRepo = new InMemoryMessageRepository();
    const chatService = new ChatService(chatRepo, messageRepo, {
      autoCreateUsers: true,
    });
    app = createApp({ chatService });
  });

  afterEach(async () => {
    await pool.end();
  });

  describe('1. POST /chat/create', () => {
    it('creates a 1:1 chat and returns the same chatId regardless of user order', async () => {
      const first = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      expect(first.body.chatId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
      expect(first.body.created).toBe(true);
      expect(first.body.memberIds).toEqual(['alice', 'bob']);

      const second = await request(app)
        .post('/chat/create')
        .send({ userAId: 'bob', userBId: 'alice' })
        .expect(200);

      expect(second.body.chatId).toBe(first.body.chatId);
      expect(second.body.created).toBe(false);
      expect(second.body.memberIds).toEqual(['alice', 'bob']);
    });

    it('rejects creating a chat with the same userAId and userBId', async () => {
      const res = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'alice' })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 when autoCreateUsers is false and users do not exist', async () => {
      const strictService = new ChatService(
        new PostgresChatRepository(pool),
        messageRepo,
        { autoCreateUsers: false },
      );
      const strictApp = createApp({ chatService: strictService });

      await request(strictApp)
        .post('/chat/create')
        .send({ userAId: 'missing-a', userBId: 'missing-b' })
        .expect(404);

      await request(strictApp)
        .post('/user')
        .send({ id: 'u1', name: 'Alice', email: 'alice@example.com' })
        .expect(201);
      await request(strictApp)
        .post('/user')
        .send({ id: 'u2', name: 'Bob', email: 'bob@example.com' })
        .expect(201);

      const created = await request(strictApp)
        .post('/chat/create')
        .send({ userAId: 'u1', userBId: 'u2' })
        .expect(201);

      expect(created.body.memberIds).toEqual(['u1', 'u2']);
    });
  });

  describe('2 & 3. POST /chat/:chatId/message/send & GET /chat/:chatId/messages', () => {
    it('stores messages with timestamps and returns them ordered by timestamp with limit support', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      const m1 = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'alice', text: 'Hello Bob' })
        .expect(201);
      const m2 = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'bob', text: 'Hey Alice!' })
        .expect(201);
      const m3 = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'alice', text: 'How are you?' })
        .expect(201);

      expect(m1.body.timestamp).toBeTruthy();
      expect(m1.body.readBy).toEqual({});

      // Default ascending chronological order
      const all = await request(app)
        .get(`/chat/${chatId}/messages?limit=50`)
        .expect(200);

      expect(all.body.count).toBe(3);
      expect(all.body.messages.map((m: { messageId: string }) => m.messageId)).toEqual([
        m1.body.messageId,
        m2.body.messageId,
        m3.body.messageId,
      ]);

      // Latest 2 messages in ascending chronological order
      const latestTwo = await request(app)
        .get(`/chat/${chatId}/messages?limit=2`)
        .expect(200);

      expect(latestTwo.body.count).toBe(2);
      expect(
        latestTwo.body.messages.map((m: { messageId: string }) => m.messageId),
      ).toEqual([m2.body.messageId, m3.body.messageId]);

      // Descending order option
      const desc = await request(app)
        .get(`/chat/${chatId}/messages?limit=2&order=desc`)
        .expect(200);

      expect(desc.body.messages.map((m: { messageId: string }) => m.messageId)).toEqual([
        m3.body.messageId,
        m2.body.messageId,
      ]);
    });

    it('rejects sending a message from a non-member with 403', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      const res = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'mallory', text: 'Intruder!' })
        .expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('rejects invalid limit or non-existent chatId', async () => {
      await request(app)
        .get('/chat/00000000-0000-4000-8000-000000000000/messages?limit=50')
        .expect(404);

      await request(app)
        .get('/chat/not-a-uuid/messages?limit=50')
        .expect(400);
    });
  });

  describe('4. POST /chat/:chatId/message/:messageId/read', () => {
    it('records and persists read receipts in Firestore', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice@example.com', userBId: 'bob@example.com' })
        .expect(201);

      const sent = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'alice@example.com', text: 'Did you see this?' })
        .expect(201);

      const receipt = await request(app)
        .post(`/chat/${chatId}/message/${sent.body.messageId}/read`)
        .send({ userId: 'bob@example.com' })
        .expect(200);

      expect(receipt.body.userId).toBe('bob@example.com');
      expect(receipt.body.readAt).toBeTruthy();
      expect(receipt.body.readBy['bob@example.com']).toBe(receipt.body.readAt);

      // Marking read again is idempotent and preserves first readAt
      const receiptAgain = await request(app)
        .post(`/chat/${chatId}/message/${sent.body.messageId}/read`)
        .send({ userId: 'bob@example.com' })
        .expect(200);

      expect(receiptAgain.body.readAt).toBe(receipt.body.readAt);

      // Verified via GET messages
      const messagesRes = await request(app)
        .get(`/chat/${chatId}/messages`)
        .expect(200);

      expect(messagesRes.body.messages[0].readBy['bob@example.com']).toBe(
        receipt.body.readAt,
      );
    });

    it('returns 404 for missing message and 403 for non-member', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      await request(app)
        .post(`/chat/${chatId}/message/non-existent-msg/read`)
        .send({ userId: 'bob' })
        .expect(404);

      await request(app)
        .post(`/chat/${chatId}/message/non-existent-msg/read`)
        .send({ userId: 'charlie' })
        .expect(403);
    });
  });

  describe('5. POST /chat/:chatId/lastseen', () => {
    it('updates last seen message per user in Firestore', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      const m1 = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'alice', text: 'First' })
        .expect(201);
      const m2 = await request(app)
        .post(`/chat/${chatId}/message/send`)
        .send({ senderId: 'alice', text: 'Second' })
        .expect(201);

      const ls1 = await request(app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId: 'bob', messageId: m1.body.messageId })
        .expect(200);

      expect(ls1.body.userId).toBe('bob');
      expect(ls1.body.messageId).toBe(m1.body.messageId);
      expect(ls1.body.messageTimestamp).toBe(m1.body.timestamp);

      const ls2 = await request(app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId: 'bob', messageId: m2.body.messageId })
        .expect(200);

      expect(ls2.body.messageId).toBe(m2.body.messageId);

      const allLastSeen = await request(app)
        .get(`/chat/${chatId}/lastseen`)
        .expect(200);

      expect(allLastSeen.body.lastSeen).toHaveLength(1);
      expect(allLastSeen.body.lastSeen[0].messageId).toBe(m2.body.messageId);
    });

    it('rejects unknown messageId with 404', async () => {
      const {
        body: { chatId },
      } = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      await request(app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId: 'bob', messageId: 'missing-id' })
        .expect(404);
    });
  });

  describe('6. GET /user/:userId/chats', () => {
    it('lists all chats for a user with member IDs from relational DB', async () => {
      const c1 = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'bob' })
        .expect(201);

      const c2 = await request(app)
        .post('/chat/create')
        .send({ userAId: 'alice', userBId: 'charlie' })
        .expect(201);

      await request(app)
        .post('/chat/create')
        .send({ userAId: 'bob', userBId: 'charlie' })
        .expect(201);

      const aliceChats = await request(app).get('/user/alice/chats').expect(200);

      expect(aliceChats.body.userId).toBe('alice');
      expect(aliceChats.body.chats).toHaveLength(2);

      const chatIds = aliceChats.body.chats.map((c: { chatId: string }) => c.chatId);
      expect(chatIds).toContain(c1.body.chatId);
      expect(chatIds).toContain(c2.body.chatId);

      const chatWithBob = aliceChats.body.chats.find(
        (c: { chatId: string }) => c.chatId === c1.body.chatId,
      );
      expect(chatWithBob.memberIds).toEqual(['alice', 'bob']);

      const unknownUserChats = await request(app).get('/user/nobody/chats').expect(200);
      expect(unknownUserChats.body.chats).toEqual([]);
    });
  });
});

