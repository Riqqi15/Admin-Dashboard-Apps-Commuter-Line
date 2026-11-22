export type TokenPurpose = 'session' | 'csrf' | 'installation';

export interface TokenService {
  generate(): string;
  hash(purpose: TokenPurpose, token: string): string;
}
