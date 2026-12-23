export class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export class ProviderNotRegisteredError extends DomainError {
  constructor(provider: string) {
    super(`Provider '${provider}' is not registered`, 'PROVIDER_NOT_REGISTERED', 404);
    this.name = 'ProviderNotRegisteredError';
  }
}

export class ValidationError extends DomainError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR', 400);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super(`${entity} '${id}' not found`, 'NOT_FOUND', 404);
    this.name = 'NotFoundError';
  }
}
