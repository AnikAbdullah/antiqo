import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { paymentResultPage } from './payment-result-page';
import { CallbackResult, PaymentsService } from './payments.service';
import { ApiData } from '../common/serialization/api-response.decorators';
import { IpnReceivedResponse } from './dto/payment-responses.dto';

// Where SSLCommerz sends the buyer's browser (success / fail / cancel) and
// its own server (ipn). None of these are called by our clients directly.
@ApiExcludeController()
@Public()
@Controller('payments/sslcommerz')
export class SslcommerzController {
  private readonly returnUrl: string | null;

  constructor(
    private readonly payments: PaymentsService,
    config: ConfigService,
  ) {
    this.returnUrl = config.get<string>('PAYMENT_RETURN_URL') || null;
  }

  @Post('success')
  async success(@Body() body: Record<string, unknown>, @Res() res: Response) {
    this.reply(res, await this.payments.handleSuccess(body));
  }

  @Post('fail')
  async fail(@Body() body: Record<string, unknown>, @Res() res: Response) {
    this.reply(res, await this.payments.handleFailure(body, 'failed'));
  }

  @Post('cancel')
  async cancel(@Body() body: Record<string, unknown>, @Res() res: Response) {
    this.reply(res, await this.payments.handleFailure(body, 'cancelled'));
  }

  @ApiData(IpnReceivedResponse)
  @HttpCode(HttpStatus.OK)
  @Post('ipn')
  ipn(@Body() body: Record<string, unknown>) {
    return this.payments.handleIpn(body);
  }

  private reply(res: Response, result: CallbackResult) {
    if (this.returnUrl) {
      const target = new URL(this.returnUrl);
      target.searchParams.set('status', result.outcome);
      if (result.orderId) {
        target.searchParams.set('orderId', String(result.orderId));
      }
      res.redirect(HttpStatus.SEE_OTHER, target.toString());
      return;
    }
    res
      .status(
        result.outcome === 'paid' ? HttpStatus.OK : HttpStatus.BAD_REQUEST,
      )
      .type('html')
      .send(paymentResultPage(result.outcome, result.message, result.orderId));
  }
}
