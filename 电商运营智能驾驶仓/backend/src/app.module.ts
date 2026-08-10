import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { PlatformModule } from './platform/platform.module';
import { MetricsModule } from './metrics/metrics.module';
import { DataModule } from './data/data.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AssistantModule } from './assistant/assistant.module';
import { ProductModule } from './product/product.module';
import { AdsModule } from './ads/ads.module';
import { AutoExecModule } from './auto-exec/auto-exec.module';
import { AgentCollabModule } from './agent-collab/agent-collab.module';
import { AgentMarketModule } from './agent-market/agent-market.module';
import { ContentModule } from './content/content.module';
import { TaskModule } from './task/task.module';
import { NotificationModule } from './notification/notification.module';
import { SettingsModule } from './settings/settings.module';
import { HealthModule } from './health/health.module';
import { RedisModule } from './redis/redis.module';
import { AgentWorkerModule } from './common/agent/agent-worker.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.example'],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get<string>('DB_PORT', '5432')),
        username: config.get<string>('DB_USER', 'cockpit'),
        password: config.get<string>('DB_PASSWORD', 'cockpit'),
        database: config.get<string>('DB_NAME', 'cockpit'),
        autoLoadEntities: true,
        // 生产与开发均不使用 synchronize；表结构以 database/schema.sql 为准
        synchronize: false,
        logging: config.get<string>('NODE_ENV') === 'development',
      }),
    }),
    RedisModule,
    AgentWorkerModule,
    HealthModule,
    AuthModule,
    UsersModule,
    PlatformModule,
    MetricsModule,
    DataModule,
    DashboardModule,
    AssistantModule,
    ProductModule,
    AdsModule,
    AutoExecModule,
    AgentCollabModule,
    AgentMarketModule,
    ContentModule,
    TaskModule,
    NotificationModule,
    SettingsModule,
  ],
})
export class AppModule {}
