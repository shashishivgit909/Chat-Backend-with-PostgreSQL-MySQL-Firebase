import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { ChatController } from './controllers/chatController';
import { UserController } from './controllers/userController';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createChatRouter } from './routes/chatRoutes';
import { createUserRouter } from './routes/userRoutes';
import type { ChatService } from './services/chatService';

export interface AppDependencies {
  readonly chatService: ChatService;
  readonly healthCheck?: () => Promise<{ postgres: boolean }>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', async (_req, res) => {
    const checks = deps.healthCheck ? await deps.healthCheck() : { postgres: true };
    const healthy = checks.postgres;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      checks,
      timestamp: new Date().toISOString(),
    });
  });

  const chatController = new ChatController(deps.chatService);
  const userController = new UserController(deps.chatService);

  app.use('/chat', createChatRouter(chatController));
  app.use('/user', createUserRouter(userController));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

