import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';

export type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function asyncHandler(fn: AsyncRouteHandler): AsyncRouteHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await fn(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

export function parseOrThrow<T extends ZodTypeAny>(schema: T, input: unknown): T['_output'] {
  return schema.parse(input);
}

