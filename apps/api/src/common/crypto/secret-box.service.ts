import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { ENV, Env } from '../../config/env';
import { SecretBox } from './secret-box';

/** SecretBox dùng master key từ biến môi trường. */
@Injectable()
export class SecretBoxService extends SecretBox {
  constructor(@Inject(ENV) env: Env) {
    super(env.MASTER_KEY);
  }
}

@Global()
@Module({ providers: [SecretBoxService], exports: [SecretBoxService] })
export class CryptoModule {}
