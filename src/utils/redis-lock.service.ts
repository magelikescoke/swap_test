import { Inject, Provide } from '@midwayjs/core';
import { RedisService } from '@midwayjs/redis';
import _ from 'lodash';

export interface LockOptions {
  ttl?: number;
  retryInterval?: number;
  maxWaitTime?: number;
}

export interface LockResult<T> {
  success: boolean;
  data?: T;
  fromCache?: boolean;
}

@Provide()
export class RedisLockService {
  @Inject()
  redisService: RedisService;

  private readonly DEFAULT_LOCK_TTL = 10;
  private readonly DEFAULT_RETRY_INTERVAL = 100;
  private readonly DEFAULT_MAX_WAIT_TIME = 5000;

  async acquireLock(
    lockKey: string,
    lockValue: string,
    ttl?: number
  ): Promise<boolean> {
    const result = await this.redisService.set(
      lockKey,
      lockValue,
      'EX',
      ttl || this.DEFAULT_LOCK_TTL,
      'NX'
    );
    return result === 'OK';
  }

  async releaseLock(lockKey: string, lockValue: string): Promise<void> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await this.redisService.eval(script, 1, lockKey, lockValue);
  }

  async waitForData<T>(
    cacheKey: string,
    maxWaitTime?: number,
    retryInterval?: number
  ): Promise<T | null> {
    const startTime = Date.now();
    const waitTime = maxWaitTime || this.DEFAULT_MAX_WAIT_TIME;
    const interval = retryInterval || this.DEFAULT_RETRY_INTERVAL;

    while (Date.now() - startTime < waitTime) {
      const cachedData = await this.redisService.get(cacheKey);
      if (cachedData) {
        return JSON.parse(cachedData);
      }

      await new Promise(resolve => setTimeout(resolve, interval));
    }

    throw new Error(`Timeout waiting for cache: ${cacheKey}`);
  }

  async executeWithLock<T>(
    lockKey: string,
    fetchFn: () => Promise<T>,
    options: LockOptions & { cacheKey?: string; cacheTTL?: number } = {}
  ): Promise<LockResult<T>> {
    const {
      ttl = this.DEFAULT_LOCK_TTL,
      retryInterval = this.DEFAULT_RETRY_INTERVAL,
      maxWaitTime = this.DEFAULT_MAX_WAIT_TIME,
      cacheKey,
      cacheTTL,
    } = options;

    if (cacheKey) {
      const cachedData = await this.redisService.get(cacheKey);
      if (cachedData) {
        return {
          success: true,
          data: JSON.parse(cachedData),
          fromCache: true,
        };
      }
    }

    const lockValue = `${Date.now()}_${Math.random()}`;
    const lockAcquired = await this.acquireLock(lockKey, lockValue, ttl);

    if (lockAcquired) {
      try {
        if (cacheKey) {
          const cachedDataAfterLock = await this.redisService.get(cacheKey);
          if (cachedDataAfterLock) {
            return {
              success: true,
              data: JSON.parse(cachedDataAfterLock),
              fromCache: true,
            };
          }
        }

        const data = await fetchFn();

        if (cacheKey && cacheTTL && !_.isEmpty(data)) {
          await this.redisService.set(
            cacheKey,
            JSON.stringify(data),
            'EX',
            cacheTTL
          );
        }

        return {
          success: true,
          data,
          fromCache: false,
        };
      } finally {
        await this.releaseLock(lockKey, lockValue);
      }
    } else {
      if (cacheKey) {
        const data = await this.waitForData<T>(
          cacheKey,
          maxWaitTime,
          retryInterval
        );

        if (!data) {
          throw new Error(`Failed to get data for ${cacheKey}`);
        }

        return {
          success: true,
          data,
          fromCache: true,
        };
      } else {
        throw new Error(
          `Failed to acquire lock for ${lockKey} and no cache key provided`
        );
      }
    }
  }
}
