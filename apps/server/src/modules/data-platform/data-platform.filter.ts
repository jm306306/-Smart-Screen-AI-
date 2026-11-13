import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

const ERROR_CODES: Record<number, number> = {
  400: 40001,
  401: 40101,
  403: 40301,
  404: 40401,
  409: 40901,
  429: 42901,
  500: 50001,
};

/** v1 接口统一错误包：{ code, message, requestId, data: null } */
@Catch()
export class V1ExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<{ status(n: number): { json(b: unknown): void } }>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] = '服务器内部错误';
    let requiresTicket = false;
    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      message =
        typeof payload === 'string'
          ? payload
          : ((payload as { message?: string | string[] }).message ?? exception.message);
      if (Array.isArray(message)) message = message.join('；');
      requiresTicket = Boolean((payload as { requires_operation_ticket?: boolean })?.requires_operation_ticket);
    }

    res.status(status).json({
      code: ERROR_CODES[status] ?? 50001,
      message,
      requestId: randomUUID(),
      data: null,
      ...(requiresTicket ? { requires_operation_ticket: true } : {}),
    });
  }
}
