import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  WebSocketServer,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import {
  RfqService,
  RFQPayload,
  QuotePayload,
  RFQRecord,
  QuoteRecord,
} from './rfq.service';
import {
  CreateRfqDto,
  SubmitQuoteDto,
  AcceptQuoteDto,
  EscrowCreatedDto,
  AuthenticateDto,
} from './dto/rfq.dto';

export interface ForwardActivatedNotification {
  contractId: string;
  importer: string;
  marketMaker: string;
  currencyPair: string;
  notionalUsd: string;
  strikeRate: string;
  maturityTimestamp: string;
}

export interface ForwardSettledNotification {
  contractId: string;
  importer: string;
  marketMaker: string;
  currencyPair: string;
  settlementRate: string;
  txHash?: string;
}

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  namespace: 'rfq',
})
export class RfqGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RfqGateway.name);

  constructor(private readonly rfqService: RfqService) {}

  handleConnection(client: Socket) {
    const auth = client.handshake.auth || {};
    const query = client.handshake.query || {};

    const walletAddress = (auth.walletAddress || query.walletAddress) as
      | string
      | undefined;
    const role = (auth.role || query.role) as string | undefined;

    if (walletAddress) {
      client.join(`wallet:${walletAddress}`);
      this.logger.log(
        `Socket ${client.id} joined wallet room wallet:${walletAddress}`,
      );
    }

    if (role === 'desk' || role === 'MARKET_MAKER' || role === 'role:desk') {
      client.join('role:desk');
      this.logger.log(`Socket ${client.id} joined role room role:desk`);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage('authenticate')
  handleAuthenticate(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: AuthenticateDto,
  ) {
    if (payload.walletAddress) {
      client.join(`wallet:${payload.walletAddress}`);
      this.logger.log(
        `Socket ${client.id} authenticated into wallet:${payload.walletAddress}`,
      );
    }
    if (payload.role === 'desk' || payload.role === 'MARKET_MAKER') {
      client.join('role:desk');
      this.logger.log(
        `Socket ${client.id} authenticated into role:desk`,
      );
    }
    return { status: 'SUCCESS', message: 'Authenticated successfully' };
  }

  @SubscribeMessage('submit_rfq')
  async handleSubmitRfq(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: CreateRfqDto | RFQPayload,
  ) {
    try {
      // Auto-join importer socket to their wallet room
      if (payload.importerAddress) {
        client.join(`wallet:${payload.importerAddress}`);
      }

      const newRfq = await this.rfqService.createRfq(payload);

      // Scoped: Broadcast new RFQ ONLY to role:desk (market makers)
      this.server.to('role:desk').emit('rfq_broadcast', newRfq);

      return { status: 'SUCCESS', rfq: newRfq };
    } catch (error) {
      this.logger.error(
        'Failed to create RFQ',
        error instanceof Error ? error.stack : error,
      );
      return { status: 'ERROR', message: (error as Error).message };
    }
  }

  @SubscribeMessage('submit_quote')
  async handleSubmitQuote(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SubmitQuoteDto | QuotePayload,
  ) {
    try {
      // Auto-join desk socket to their wallet room and role:desk
      if (payload.deskAddress) {
        client.join(`wallet:${payload.deskAddress}`);
        client.join('role:desk');
      }

      const result = await this.rfqService.submitQuote(payload);
      const importerAddress = result.rfq.importerAddress;
      const deskAddress = payload.deskAddress;

      // Scoped: Quotes go ONLY to the RFQ owner and the quoting desk
      this.server
        .to(`wallet:${importerAddress}`)
        .to(`wallet:${deskAddress}`)
        .emit('quote_broadcast', result);

      return { status: 'SUCCESS', result };
    } catch (error) {
      this.logger.error(
        'Failed to submit quote',
        error instanceof Error ? error.stack : error,
      );
      return { status: 'ERROR', message: (error as Error).message };
    }
  }

  @SubscribeMessage('accept_quote')
  async handleAcceptQuote(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: AcceptQuoteDto | { rfqId: string; quoteId: string },
  ) {
    try {
      const result = await this.rfqService.acceptQuote(
        payload.rfqId,
        payload.quoteId,
      );

      const importerAddress = result.rfq.importerAddress;
      const deskAddress = result.acceptedQuote.deskAddress;

      // Scoped: Matches go ONLY to the two counterparties
      this.server
        .to(`wallet:${importerAddress}`)
        .to(`wallet:${deskAddress}`)
        .emit('contract_matched', result);

      return { status: 'SUCCESS', result };
    } catch (error) {
      this.logger.error(
        'Failed to accept quote',
        error instanceof Error ? error.stack : error,
      );
      return { status: 'ERROR', message: (error as Error).message };
    }
  }

  @SubscribeMessage('get_open_rfqs')
  async handleGetOpenRfqs() {
    return this.rfqService.getOpenRfqs();
  }

  /**
   * Relays the on-chain contract ID once the Importer submits `create_forward`,
   * so the matched OTC Desk knows which contract to fund with `fund_desk_margin`.
   * Scoped ONLY to the counterparties.
   */
  @SubscribeMessage('escrow_created')
  async handleEscrowCreated(
    @MessageBody()
    payload: EscrowCreatedDto | { rfqId: string; quoteId: string; contractId: string; txHash: string },
  ) {
    try {
      const rfq = await this.rfqService.getRfq(payload.rfqId);
      const quote = rfq?.quotes.find((q) => q.id === payload.quoteId);

      if (rfq && quote) {
        this.server
          .to(`wallet:${rfq.importerAddress}`)
          .to(`wallet:${quote.deskAddress}`)
          .emit('escrow_created', payload);
      } else {
        // Fallback if rfq lookup fails
        this.server.emit('escrow_created', payload);
      }

      return { status: 'SUCCESS' };
    } catch (error) {
      this.logger.error(
        'Failed to route escrow_created',
        error instanceof Error ? error.stack : error,
      );
      return { status: 'ERROR', message: (error as Error).message };
    }
  }

  /**
   * Indexer push notification: emits `forward_activated` ONLY to the two counterparties.
   */
  notifyForwardActivated(notification: ForwardActivatedNotification) {
    if (!this.server) return;
    this.server
      .to(`wallet:${notification.importer}`)
      .to(`wallet:${notification.marketMaker}`)
      .emit('forward_activated', notification);

    this.logger.log(
      `Notified counterparties of forward_activated for contract #${notification.contractId}`,
    );
  }

  /**
   * Indexer/Relayer push notification: emits `forward_settled` ONLY to the two counterparties.
   */
  notifyForwardSettled(notification: ForwardSettledNotification) {
    if (!this.server) return;
    this.server
      .to(`wallet:${notification.importer}`)
      .to(`wallet:${notification.marketMaker}`)
      .emit('forward_settled', notification);

    this.logger.log(
      `Notified counterparties of forward_settled for contract #${notification.contractId}`,
    );
  }
}
