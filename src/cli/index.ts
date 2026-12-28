#!/usr/bin/env node
import pino from 'pino';
import { createProgram } from './program.js';
import { safeError } from '../utils/errors.js';

const logger = pino({ level: 'error', base: undefined }, pino.destination(2));
try { await createProgram().parseAsync(process.argv); }
catch (error) {
  const safe = safeError(error);
  logger.error({ code: safe.code }, safe.message);
  process.exitCode = 1;
}
