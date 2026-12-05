import { Module } from '@nestjs/common';
import { MailProcessor } from './mail.processor';
import { MailService } from './mail.service';

// The mail queue itself is registered in QueueModule.
@Module({
  providers: [MailService, MailProcessor],
  exports: [MailService],
})
export class MailModule {}
