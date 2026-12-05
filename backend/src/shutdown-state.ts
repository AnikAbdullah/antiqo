import { Injectable } from '@nestjs/common';

// Set when SIGTERM/SIGINT arrives. The app keeps answering while queued jobs
// and requests in flight finish, but the readiness check reports it as
// stopping, so a load balancer sends new traffic elsewhere.
@Injectable()
export class ShutdownState {
  private stopping = false;

  begin() {
    this.stopping = true;
  }

  get isStopping() {
    return this.stopping;
  }
}
