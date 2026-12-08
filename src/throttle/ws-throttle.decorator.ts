import { SetMetadata } from '@nestjs/common';

/**
 * `default` covers every gateway event; `write` is the stricter budget for
 * events that create or change database rows.
 */
export type WsThrottleTier = 'default' | 'write';

export const WS_THROTTLE_TIER = 'ws-throttle:tier';

/** Selects the rate-limit budget a gateway handler draws from. */
export const WsThrottle = (tier: WsThrottleTier) => SetMetadata(WS_THROTTLE_TIER, tier);
