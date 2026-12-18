# Chat Backend (PostgreSQL + Firebase Firestore)

A 1:1 chat backend built with **Node.js**, **TypeScript (strict mode)**, **PostgreSQL**, and **Firebase Firestore**.

## Architecture

- **PostgreSQL** (`sql/schema.sql`): Stores relational entities and membership integrity:
  - `users`: User accounts (`id`, `name`, `email`, `created_at`, `updated_at`)
  - `chats`: 1:1 direct chats with a unique canonical `direct_pair_key` (guarantees one chat per user pair regardless of `(userAId, userBId)` order and safe under concurrent requests)
  - `chat_members`: Join table enforcing chat membership with foreign keys and an index on `user_id`
- **Firebase Firestore**: Stores high-write messaging data:
  - `chats/{chatId}/messages/{messageId}`: Message documents (`chatId`, `senderId`, `text`, `createdAt`, `readBy` map of `userId -> Timestamp`)
  - `chats/{chatId}/lastSeen/{userId}`: Per-user last seen pointer (`chatId`, `userId`, `messageId`, `messageTimestamp`, `updatedAt`)

## Project Structure

```text
├── sql/schema.sql                            # PostgreSQL DDL
├── src/
│   ├── index.ts                              # Server entrypoint & graceful shutdown
│   ├── app.ts                                # Express app wiring
│   ├── config/env.ts                         # Strict Zod env configuration
│   ├── db/
│   │   ├── postgres.ts                       # pg Pool, migration runner, health check
│   │   ├── migrate.ts                        # CLI migration script
│   │   └── firestore.ts                      # Firebase Admin SDK initializer
│   ├── types/chat.ts                         # Strict domain & DTO types
│   ├── repositories/
│   │   ├── interfaces.ts                     # Repository contracts
│   │   ├── postgresChatRepository.ts         # Parameterized PostgreSQL queries
│   │   └── firestoreMessageRepository.ts     # Firestore messages, read receipts, last seen
│   ├── services/chatService.ts               # Core business logic & membership checks
│   ├── controllers/                          # HTTP request/response handlers
│   ├── routes/                               # Express route definitions
│   ├── validation/schemas.ts                 # Zod input validation schemas
│   └── middleware/                           # Async wrapper & centralized error handler
├── tests/                                    # Integration & unit tests (Jest + Supertest + pg-mem)
└── firebase.json                             # Firebase Emulator configuration (optional)
```

## Setup & Running Locally

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Update `.env` with your PostgreSQL `DATABASE_URL` and Firebase credentials:
- **Local Emulator**: set `FIRESTORE_EMULATOR_HOST=localhost:8080` and `FIREBASE_PROJECT_ID=demo-chat-app`
- **Firebase Project (JSON file)**: set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json` and `FIREBASE_PROJECT_ID=...`
- **Firebase Project (inline env vars)**: set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`

### 3. Ensure PostgreSQL & Firebase are configured

- Point `DATABASE_URL` in `.env` to your local or hosted PostgreSQL database (e.g., local PostgreSQL, Neon, or Supabase).
- Configure your Firebase project credentials in `.env` (or start the local Firebase Emulator with `firebase emulators:start --only firestore`).

### 4. Run migrations & start the server

```bash
npm run migrate
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

### 5. Run tests & typecheck

```bash
npm run typecheck
npm test
```

The test suite runs against real PostgreSQL SQL via `pg-mem` and validates all 6 API endpoints plus Firestore repository behavior without requiring external services.

---

## API Reference

### 1. Create or Get Chat
`POST /chat/create`

Creates a 1:1 chat between two users or returns the existing chat if one already exists (order-independent).

**Request:**
```json
{
  "userAId": "alice",
  "userBId": "bob"
}
```

**Response (`201 Created` or `200 OK`):**
```json
{
  "chatId": "550e8400-e29b-41d4-a716-446655440000",
  "memberIds": ["alice", "bob"],
  "created": true,
  "createdAt": "2026-01-01T00:00:00.000Z"
}
```

> Note: By default (`AUTO_CREATE_USERS=true`), unknown user IDs are automatically created in the PostgreSQL `users` table inside the same transaction so you can immediately call `POST /chat/create`. Set `AUTO_CREATE_USERS=false` to enforce pre-existing users created via `POST /user`.

---

### 2. Send Message
`POST /chat/:chatId/message/send`

Verifies chat existence and sender membership in PostgreSQL, then stores the message in Firestore with a timestamp.

**Request:**
```json
{
  "senderId": "alice",
  "text": "Hey Bob, how are you?"
}
```

**Response (`201 Created`):**
```json
{
  "messageId": "9xK2mPqR8vT1wYzA",
  "chatId": "550e8400-e29b-41d4-a716-446655440000",
  "senderId": "alice",
  "text": "Hey Bob, how are you?",
  "timestamp": "2026-01-01T00:00:01.000Z",
  "readBy": {}
}
```

---

### 3. Get Messages
`GET /chat/:chatId/messages?limit=50&order=asc`

Fetches up to `limit` (1–100, default `50`) latest messages from Firestore ordered by timestamp (`asc` default for chronological chat display, or `desc`).

**Response (`200 OK`):**
```json
{
  "chatId": "550e8400-e29b-41d4-a716-446655440000",
  "count": 1,
  "messages": [
    {
      "messageId": "9xK2mPqR8vT1wYzA",
      "chatId": "550e8400-e29b-41d4-a716-446655440000",
      "senderId": "alice",
      "text": "Hey Bob, how are you?",
      "timestamp": "2026-01-01T00:00:01.000Z",
      "readBy": {}
    }
  ]
}
```

---

### 4. Mark Message Read
`POST /chat/:chatId/message/:messageId/read`

Updates the read receipt map on the Firestore message document atomically inside a transaction (idempotent; safely supports user IDs containing special characters such as `.`).

**Request:**
```json
{
  "userId": "bob"
}
```

**Response (`200 OK`):**
```json
{
  "chatId": "550e8400-e29b-41d4-a716-446655440000",
  "messageId": "9xK2mPqR8vT1wYzA",
  "userId": "bob",
  "readAt": "2026-01-01T00:00:05.000Z",
  "readBy": {
    "bob": "2026-01-01T00:00:05.000Z"
  }
}
```

---

### 5. Update Last Seen Message
`POST /chat/:chatId/lastseen`

Verifies chat membership in PostgreSQL and message existence in Firestore, then updates `chats/{chatId}/lastSeen/{userId}` in Firestore.

**Request:**
```json
{
  "userId": "bob",
  "messageId": "9xK2mPqR8vT1wYzA"
}
```

**Response (`200 OK`):**
```json
{
  "chatId": "550e8400-e29b-41d4-a716-446655440000",
  "userId": "bob",
  "messageId": "9xK2mPqR8vT1wYzA",
  "messageTimestamp": "2026-01-01T00:00:01.000Z",
  "updatedAt": "2026-01-01T00:00:06.000Z"
}
```

---

### 6. List User Chats
`GET /user/:userId/chats`

Returns all chats that `userId` participates in along with member IDs from PostgreSQL, sorted by most recently active.

**Response (`200 OK`):**
```json
{
  "userId": "alice",
  "chats": [
    {
      "chatId": "550e8400-e29b-41d4-a716-446655440000",
      "type": "direct",
      "memberIds": ["alice", "bob"],
      "createdAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": "2026-01-01T00:00:01.000Z"
    }
  ]
}
```

---

### Supplementary Endpoints
- `GET /health` — Server and PostgreSQL health check
- `POST /user` — Create or update a user (`{ id, name?, email? }`) in PostgreSQL
- `GET /user/:userId` — Fetch user details from PostgreSQL
- `GET /chat/:chatId/lastseen` — Fetch all users' last seen states for a chat from Firestore

