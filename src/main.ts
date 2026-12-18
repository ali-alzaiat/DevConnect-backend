import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, VersioningType, LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { ConfigService } from '@nestjs/config';
import { SocketIoAdapter } from './common/adapters/socket-io.adapter';
import { NestExpressApplication } from '@nestjs/platform-express';
import { applyHttpHardening } from './common/security/http-hardening';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  const configService = app.get<ConfigService>(ConfigService);

  applyHttpHardening(app, configService.get<string>('TRUST_PROXY'));

  app.useGlobalFilters(new PrismaExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  const frontendUrl = configService.get<string>('FRONTEND_URL');
  app.enableCors({
    origin: frontendUrl ? [frontendUrl] : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });
  const socketAdapter = new SocketIoAdapter(app, frontendUrl);
  const redisUrl = configService.get<string>('REDIS_URL');
  if (redisUrl) await socketAdapter.connectToRedis(redisUrl);
  app.useWebSocketAdapter(socketAdapter);

  const logger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);

  app.useLogger(logger);

  //Swagger setup
  const config = new DocumentBuilder()
    .setTitle('DevConnect API')
    .setDescription('The DevConnect API documentation')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'JWT-auth', // The name of the scheme
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'dc_pat_...',
        description:
          'Personal API token from Settings > Developer. Works only on endpoints that list x-api-token-scopes, and only with those scopes.',
      },
      'api-token',
    )
    // This adds the "lock" icon to every endpoint automatically
    .addSecurityRequirements('JWT-auth')
    .build();

  const options = {
    operationIdFactory: (controllerKey: string, methodKey: string) => methodKey,
  };

  const documentFactory = () =>
    SwaggerModule.createDocument(app, config, options);
  SwaggerModule.setup('api', app, documentFactory);

  await app.listen(configService.get<number>('PORT') ?? 3000);
}
bootstrap().catch((err) => {
  console.error(err);
});
