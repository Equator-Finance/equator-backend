import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(4000),

  // Database & Redis
  DATABASE_URL: Joi.string().required().messages({
    'any.required': 'DATABASE_URL is a required environment variable',
  }),
  REDIS_URL: Joi.string().default('redis://localhost:6379'),

  // CORS allowlist (comma-separated) shared by HTTP and the Socket.IO gateway.
  // Required in production; `*` must be set explicitly to allow every origin.
  CORS_ORIGINS: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required().messages({
      'any.required': 'CORS_ORIGINS is required in production environment',
    }),
    otherwise: Joi.string().allow('').optional(),
  }),

  // Socket.IO abuse limits
  WS_MAX_PAYLOAD_BYTES: Joi.number().integer().positive().default(16384),
  WS_RATE_LIMIT_WINDOW_MS: Joi.number().integer().positive().default(60000),
  WS_RATE_LIMIT: Joi.number().integer().positive().default(60),
  WS_WRITE_RATE_LIMIT: Joi.number().integer().positive().default(10),

  // Stellar & Soroban
  SOROBAN_RPC_URL: Joi.string().uri().default('https://soroban-testnet.stellar.org'),
  STELLAR_NETWORK_PASSPHRASE: Joi.string().default('Test SDF Network ; September 2015'),

  // In production, ESCROW_CONTRACT_ID must be configured for the on-chain engine
  ESCROW_CONTRACT_ID: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required().messages({
      'any.required': 'ESCROW_CONTRACT_ID is required in production environment',
    }),
    otherwise: Joi.string().allow('').optional().default(''),
  }),

  // Oracle configuration
  ORACLE_SECRET_KEY: Joi.string().allow('').optional(),
  ORACLE_RATE_SOURCE_URL: Joi.string().allow('').optional(),

  // Security & Compliance
  JWT_SECRET: Joi.string().default('super-secret-jwt-key-change-in-production'),
  SUMSUB_APP_TOKEN: Joi.string().allow('').optional(),
});
