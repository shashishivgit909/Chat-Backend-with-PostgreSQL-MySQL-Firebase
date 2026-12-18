import { createApp } from './app';
import { loadEnv } from './config/env';
import { initFirestore } from './db/firestore';
import { checkPostgresHealth, createPostgresPool, runMigrations } from './db/postgres';
import { FirestoreMessageRepository } from './repositories/firestoreMessageRepository';
import { PostgresChatRepository } from './repositories/postgresChatRepository';
import { ChatService } from './services/chatService';

async function bootstrap(): Promise<void> {
  const env = loadEnv();

  const pool = createPostgresPool(env.DATABASE_URL);
  if (env.AUTO_MIGRATE) {
    await runMigrations(pool);
  }

  const firestore = initFirestore(env);

  const chatRepo = new PostgresChatRepository(pool);
  const messageRepo = new FirestoreMessageRepository(firestore);
  const chatService = new ChatService(chatRepo, messageRepo, {
    autoCreateUsers: env.AUTO_CREATE_USERS,
  });

  const app = createApp({
    chatService,
    healthCheck: async () => ({
      postgres: await checkPostgresHealth(pool),
    }),
  });

  const server = app.listen(env.PORT, () => {
    console.log(`Chat backend listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(() => {
      pool
        .end()
        .then(() => {
          console.log('Database pool closed.');
          process.exit(0);
        })
        .catch((err: unknown) => {
          console.error('Error closing database pool:', err);
          process.exit(1);
        });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

