import { AppError } from '@core/errors';
import type { IdempotencyRecord, State } from '@core/types';
import { nowUtcIso } from '@core/time';
import { bodyHash } from '@core/utils';

export interface IdempotentReplay {
  replay: true;
  statusCode: number;
  body: unknown;
}

export interface IdempotentFresh {
  replay: false;
  requestHash: string;
}

export type IdempotencyCheck = IdempotentReplay | IdempotentFresh;

export class IdempotencyStore {
  public constructor(private readonly state: State) {}

  public start(scope: string, key: string, requestBody: unknown): IdempotencyCheck {
    const normalizedHash = bodyHash(requestBody);
    const lookupKey = `${scope}:${key}`;
    const existing = this.state.idempotencyRecords.get(lookupKey);

    if (existing) {
      if (existing.requestHash !== normalizedHash) {
        throw new AppError(
          'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY',
          'Idempotency key reused with a different request body.',
          409
        );
      }

      return {
        replay: true,
        statusCode: existing.statusCode,
        body: existing.responseBody
      };
    }

    return {
      replay: false,
      requestHash: normalizedHash
    };
  }

  public finish(
    scope: string,
    key: string,
    requestHash: string,
    statusCode: number,
    responseBody: unknown
  ): void {
    const record: IdempotencyRecord = {
      key,
      scope,
      requestHash,
      statusCode,
      responseBody,
      createdAt: nowUtcIso()
    };

    this.state.idempotencyRecords.set(`${scope}:${key}`, record);
  }
}
