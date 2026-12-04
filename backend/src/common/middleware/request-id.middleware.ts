import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';

const VALID_ID = /^[A-Za-z0-9-]{8,64}$/;

export interface RequestWithId extends Request {
  requestId?: string;
}

// Tags every request with an id (reusing a sane incoming X-Request-Id) so a
// log line, an audit row and a client bug report can be matched up.
export function requestId(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.header('x-request-id');
  const id = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
