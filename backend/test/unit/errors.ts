import { HttpException } from '@nestjs/common';

// "409 OFFER_ALREADY_OPEN" for a coded HttpException, so a test can say
// which rule refused a call in one line.
export async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (!(error instanceof HttpException)) {
      throw error;
    }
    const body = error.getResponse() as { code?: string } | string;
    const code = typeof body === 'object' ? body.code : undefined;
    return `${error.getStatus()}${code ? ` ${code}` : ''}`;
  }
  return 'allowed';
}
