import type { PostgresPoolLike } from '../db/postgres';
import { NotFoundError } from '../middleware/errorHandler';
import type {
  ChatRecord,
  CreateOrGetChatResult,
  UpsertUserInput,
  UserRecord,
} from '../types/chat';
import type { RelationalChatRepository } from './interfaces';

interface UserRow {
  id: string;
  name: string | null;
  email: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ChatRow {
  id: string;
  type: 'direct';
  created_at: Date | string;
  updated_at: Date | string;
}

interface ChatWithMemberRow {
  chat_id: string;
  type: 'direct';
  created_at: Date | string;
  updated_at: Date | string;
  member_id: string;
}

interface MemberIdRow {
  user_id: string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function buildDirectPairKey(userAId: string, userBId: string): string {
  const sorted = userAId < userBId ? [userAId, userBId] : [userBId, userAId];
  return JSON.stringify(sorted);
}

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export class PostgresChatRepository implements RelationalChatRepository {
  constructor(private readonly pool: PostgresPoolLike) {}

  async upsertUser(input: UpsertUserInput): Promise<UserRecord> {
    const result = await this.pool.query<UserRow>(
      `
        INSERT INTO users (id, name, email)
        VALUES ($1, $2, $3)
        ON CONFLICT (id) DO UPDATE
          SET name = COALESCE(EXCLUDED.name, users.name),
              email = COALESCE(EXCLUDED.email, users.email),
              updated_at = NOW()
        RETURNING id, name, email, created_at, updated_at
      `,
      [input.id, input.name ?? null, input.email ?? null],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to upsert user');
    }
    return mapUserRow(row);
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    const result = await this.pool.query<UserRow>(
      `SELECT id, name, email, created_at, updated_at FROM users WHERE id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return row ? mapUserRow(row) : null;
  }

  async createOrGetDirectChat(
    userAId: string,
    userBId: string,
    autoCreateUsers: boolean,
  ): Promise<CreateOrGetChatResult> {
    const pairKey = buildDirectPairKey(userAId, userBId);
    const orderedMembers = userAId < userBId ? [userAId, userBId] : [userBId, userAId];
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      if (autoCreateUsers) {
        await client.query(
          `INSERT INTO users (id) VALUES ($1), ($2) ON CONFLICT (id) DO NOTHING`,
          [orderedMembers[0], orderedMembers[1]],
        );
      } else {
        const existingUsers = await client.query<{ id: string }>(
          `SELECT id FROM users WHERE id IN ($1, $2)`,
          [orderedMembers[0], orderedMembers[1]],
        );
        const foundIds = new Set(existingUsers.rows.map((r) => r.id));
        const missing = orderedMembers.filter((id) => !foundIds.has(id));
        if (missing.length > 0) {
          throw new NotFoundError(`User(s) not found: ${missing.join(', ')}`);
        }
      }

      const existingBeforeInsert = await client.query<ChatRow>(
        `SELECT id, type, created_at, updated_at FROM chats WHERE direct_pair_key = $1`,
        [pairKey],
      );

      let chatRow = existingBeforeInsert.rows[0];
      let created = false;

      if (!chatRow) {
        const inserted = await client.query<ChatRow>(
          `
            INSERT INTO chats (type, direct_pair_key)
            VALUES ('direct', $1)
            ON CONFLICT (direct_pair_key) DO NOTHING
            RETURNING id, type, created_at, updated_at
          `,
          [pairKey],
        );

        chatRow = inserted.rows[0];
        if (chatRow) {
          created = true;
        } else {
          // Concurrent insert won the race; fetch the committed row
          const existingAfterConflict = await client.query<ChatRow>(
            `SELECT id, type, created_at, updated_at FROM chats WHERE direct_pair_key = $1`,
            [pairKey],
          );
          chatRow = existingAfterConflict.rows[0];
        }
      }

      if (!chatRow) {
        throw new Error('Failed to create or retrieve direct chat');
      }

      await client.query(
        `
          INSERT INTO chat_members (chat_id, user_id)
          VALUES ($1, $2), ($1, $3)
          ON CONFLICT (chat_id, user_id) DO NOTHING
        `,
        [chatRow.id, orderedMembers[0], orderedMembers[1]],
      );

      const membersResult = await client.query<MemberIdRow>(
        `SELECT user_id FROM chat_members WHERE chat_id = $1 ORDER BY user_id ASC`,
        [chatRow.id],
      );

      await client.query('COMMIT');

      return {
        chatId: chatRow.id,
        memberIds: membersResult.rows.map((r) => r.user_id),
        created,
        createdAt: toIsoString(chatRow.created_at),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getChatById(chatId: string): Promise<ChatRecord | null> {
    const result = await this.pool.query<ChatWithMemberRow>(
      `
        SELECT
          c.id AS chat_id,
          c.type,
          c.created_at,
          c.updated_at,
          cm.user_id AS member_id
        FROM chats c
        INNER JOIN chat_members cm ON cm.chat_id = c.id
        WHERE c.id = $1
        ORDER BY cm.user_id ASC
      `,
      [chatId],
    );

    const firstRow = result.rows[0];
    if (!firstRow) {
      return null;
    }

    return {
      chatId: firstRow.chat_id,
      type: firstRow.type,
      memberIds: result.rows.map((r) => r.member_id),
      createdAt: toIsoString(firstRow.created_at),
      updatedAt: toIsoString(firstRow.updated_at),
    };
  }

  async isChatMember(chatId: string, userId: string): Promise<boolean> {
    const result = await this.pool.query<{ exists_flag: number }>(
      `SELECT 1 AS exists_flag FROM chat_members WHERE chat_id = $1 AND user_id = $2 LIMIT 1`,
      [chatId, userId],
    );
    return result.rows.length > 0;
  }

  async touchChatUpdatedAt(chatId: string): Promise<void> {
    await this.pool.query(`UPDATE chats SET updated_at = NOW() WHERE id = $1`, [chatId]);
  }

  async listUserChats(userId: string): Promise<ChatRecord[]> {
    const result = await this.pool.query<ChatWithMemberRow>(
      `
        SELECT
          c.id AS chat_id,
          c.type,
          c.created_at,
          c.updated_at,
          cm.user_id AS member_id
        FROM chats c
        INNER JOIN chat_members my_cm
          ON my_cm.chat_id = c.id AND my_cm.user_id = $1
        INNER JOIN chat_members cm
          ON cm.chat_id = c.id
        ORDER BY c.updated_at DESC, c.created_at DESC, cm.user_id ASC
      `,
      [userId],
    );

    const chatMap = new Map<
      string,
      {
        chatId: string;
        type: 'direct';
        memberIds: string[];
        createdAt: string;
        updatedAt: string;
      }
    >();

    for (const row of result.rows) {
      let entry = chatMap.get(row.chat_id);
      if (!entry) {
        entry = {
          chatId: row.chat_id,
          type: row.type,
          memberIds: [],
          createdAt: toIsoString(row.created_at),
          updatedAt: toIsoString(row.updated_at),
        };
        chatMap.set(row.chat_id, entry);
      }
      entry.memberIds.push(row.member_id);
    }

    return Array.from(chatMap.values());
  }
}

