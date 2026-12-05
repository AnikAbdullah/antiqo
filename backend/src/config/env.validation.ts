import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

const BOOLEAN = ['true', 'false'];

class EnvironmentVariables {
  @IsOptional()
  @IsIn(['development', 'production', 'test'])
  NODE_ENV?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  @IsOptional()
  @IsIn(['json', 'text'])
  LOG_FORMAT?: string;

  @IsString()
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL must be a postgres:// connection URL',
  })
  DATABASE_URL: string;

  @IsString()
  @MinLength(16)
  JWT_SECRET: string;

  @IsOptional()
  @Matches(/^rediss?:\/\//, {
    message: 'REDIS_URL must be a redis:// or rediss:// connection URL',
  })
  REDIS_URL?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{1,40}$/, {
    message: 'QUEUE_PREFIX may only use letters, digits, - and _',
  })
  QUEUE_PREFIX?: string;

  @IsOptional()
  @Matches(/^\d+[smhd]$/, {
    message: 'JWT_EXPIRES_IN must look like 15m, 1h or 7d',
  })
  JWT_EXPIRES_IN?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  REFRESH_TOKEN_TTL_DAYS?: number;

  @IsOptional()
  @Matches(/^https?:\/\//, { message: 'APP_URL must start with http(s)://' })
  APP_URL?: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  @IsOptional()
  @IsString()
  MAIL_HOST?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  MAIL_PORT?: number;

  @IsOptional()
  @IsIn(BOOLEAN)
  MAIL_SECURE?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  DELIVERY_FEE?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  RETURN_WINDOW_DAYS?: number;

  @IsOptional()
  @IsIn(BOOLEAN)
  REQUIRE_VERIFIED_EMAIL?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  THROTTLE_LIMIT?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  AUTH_THROTTLE_LIMIT?: number;

  @IsOptional()
  @Matches(/^https?:\/\//, { message: 'API_URL must start with http(s)://' })
  API_URL?: string;

  @IsOptional()
  @IsString()
  SSLCOMMERZ_STORE_ID?: string;

  @IsOptional()
  @IsString()
  SSLCOMMERZ_STORE_PASSWORD?: string;

  @IsOptional()
  @IsIn(BOOLEAN)
  SSLCOMMERZ_SANDBOX?: string;

  @IsOptional()
  @Matches(/^https:\/\//, {
    message: 'PAYMENT_IPN_URL must be a public https:// URL',
  })
  PAYMENT_IPN_URL?: string;

  @IsOptional()
  @Matches(/^https?:\/\//, {
    message: 'PAYMENT_RETURN_URL must start with http(s)://',
  })
  PAYMENT_RETURN_URL?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(1440)
  PAYMENT_EXPIRY_MINUTES?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  COMMISSION_PERCENT?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  CHAT_MESSAGE_LIMIT?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  COMMENT_THROTTLE_LIMIT?: number;

  @IsOptional()
  @IsString()
  GEMINI_API_KEY?: string;

  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9.-]*$/, {
    message: 'GEMINI_MODEL must be a model name such as gemini-3.5-flash-lite',
  })
  GEMINI_MODEL?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  AI_DAILY_LIMIT?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  AI_THROTTLE_LIMIT?: number;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  GITHUB_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  GITHUB_CLIENT_SECRET?: string;

  @IsOptional()
  @Matches(/^https?:\/\//, {
    message: 'OAUTH_REDIRECT_URL must start with http(s)://',
  })
  OAUTH_REDIRECT_URL?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'CLOUDINARY_CLOUD_NAME may only use letters, digits, - and _',
  })
  CLOUDINARY_CLOUD_NAME?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_KEY?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_SECRET?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/, {
    message: 'CLOUDINARY_FOLDER must be a folder path such as antiqo',
  })
  CLOUDINARY_FOLDER?: string;
}

// Settings that only work together: half of a pair is almost always a typo.
const TOGETHER: string[][] = [
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
  ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
];

export function validateEnv(config: Record<string, unknown>) {
  const env = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const problems = validateSync(env, { skipMissingProperties: false }).flatMap(
    (error) => Object.values(error.constraints ?? {}),
  );
  if (
    env.NODE_ENV === 'production' &&
    typeof env.JWT_SECRET === 'string' &&
    env.JWT_SECRET.length < 32
  ) {
    problems.push('JWT_SECRET must be at least 32 characters in production');
  }
  for (const keys of TOGETHER) {
    const set = keys.filter((key) => Boolean(config[key]));
    if (set.length > 0 && set.length < keys.length) {
      problems.push(`${keys.join(', ')} must be set together (or not at all)`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
  }
  return { ...config, ...env };
}
