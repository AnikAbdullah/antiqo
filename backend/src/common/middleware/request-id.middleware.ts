import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { runWithRequestId } from '../logging/request-context';

const VALID_ID = /^[A-Za-z0-9-]{8,64}$/;

export interface RequestWithId extends Request {
  requestId?: string;
}

// Tags every request with an id (reusing a sane incoming X-Request-Id),
// returns it in the X-Request-Id header and runs the rest of the request
// with it in scope, so log lines, audit rows, error responses and a client
// bug report can be matched up.
export function requestId(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.header('x-request-id');
  const id = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  runWithRequestId(id, next);
}
