import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { ClassConstructor } from 'class-transformer';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { toResponse, type ResponseKind } from './to-response';

@Injectable()
export class SerializeInterceptor implements NestInterceptor {
  constructor(
    private readonly type: ClassConstructor<unknown>,
    private readonly kind: ResponseKind,
  ) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(map((value: unknown) => toResponse(this.type, value, this.kind)));
  }
}
