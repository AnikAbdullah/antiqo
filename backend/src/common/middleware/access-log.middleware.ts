import { Logger } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { currentRequestId, runWithRequestId } from '../logging/request-context';

const logger = new Logger('HTTP');
// Polled by Docker every 15 s; not worth a line each time.
const QUIET = new Set(['/health']);

// One line per request when the response is sent:
//   GET /v1/products?page=2 200 14ms
// The request id is added by the logger.
export function accessLog(req: Request, res: Response, next: NextFunction) {
  if (QUIET.has(req.path)) {
    return next();
  }
  const started = process.hrtime.bigint();
  // 'finish' may fire outside the request's async context, so carry the id.
  const id = currentRequestId();
  res.on('finish', () => {
    const write = () => log(req, res, started);
    return id ? runWithRequestId(id, write) : write();
  });
  next();
}

function log(req: Request, res: Response, started: bigint) {
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  const line = `${req.method} ${req.originalUrl} ${res.statusCode} ${Math.round(ms)}ms`;
  if (res.statusCode >= 500) {
    logger.error(line);
  } else if (res.statusCode >= 400) {
    logger.warn(line);
  } else {
    logger.log(line);
  }
}
