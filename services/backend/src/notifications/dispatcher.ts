import type { NotificationChannel, NotificationRecord } from '@health-pulse/core';

export interface NotificationSink {
  readonly channel: NotificationChannel;
  send(notification: NotificationRecord): Promise<void>;
}

export class InAppSink implements NotificationSink {
  readonly channel: NotificationChannel = 'in_app';
  async send(_notification: NotificationRecord): Promise<void> {}
}

export class UnconfiguredPushSink implements NotificationSink {
  constructor(public readonly channel: NotificationChannel) {}
  async send(_notification: NotificationRecord): Promise<void> {
    throw new Error(`Delivery channel '${this.channel}' is not configured yet`);
  }
}

export class NotificationDispatcher {
  constructor(private readonly sinks: Map<NotificationChannel, NotificationSink>) {}

  async dispatch(notification: NotificationRecord): Promise<void> {
    const errors: string[] = [];
    for (const channel of notification.channels) {
      const sink = this.sinks.get(channel);
      if (!sink) {
        errors.push(`No sink for channel '${channel}'`);
        continue;
      }
      try {
        await sink.send(notification);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (errors.length > 0) {
      throw new Error(errors.join('; '));
    }
  }
}
