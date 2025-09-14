/* eslint-disable no-process-env */

import localeConfig from '../locales';

const getRedisConfig = (db = 0, options: Record<string, unknown> = {}) => ({
  host: '127.0.0.1',
  port: parseInt('6379', 10),
  password: '',
  db,
  ...options,
});

/*
  default中的配置项，会被config.xxxx.ts中相同配置项覆盖
*/
export default {
  koa: {
    port: 7001,
    globalPrefix: 'v1',
  },
  midwayLogger: {
    default: {
      enableFile: false,
      enableConsole: false,
    },
  },
  redis: {
    client: getRedisConfig(parseInt('0', 10)),
  },
  mongoose: {
    dataSource: {
      default: {
        uri: 'mongodb://127.0.0.1:27017/swap',
        options: {
          user: process.env.MONGODB_USER,
          pass: process.env.MONGODB_PASSWORD,
        },
      },
    },
  },
  NODE_ENV: process.env.NODE_ENV,
  // aws: {
  //   awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID,
  //   awsSecretKey: process.env.AWS_SECRET_KEY,
  //   awsRegion: process.env.AWS_REGION,
  // },
  keys: 'process.env.COOKIE_SIGN_KEY',
  i18n: {
    defaultLocale: 'en-us',
    localeTable: localeConfig,
    fallbacks: {
      '*': 'en-us',
    },
    writeCookie: false,
    resolver: false,
  },
};
