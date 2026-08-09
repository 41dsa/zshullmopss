import { Global, Module } from '@nestjs/common';
import { AgentWorkerClient } from './agent-worker.client';

@Global()
@Module({
  providers: [AgentWorkerClient],
  exports: [AgentWorkerClient],
})
export class AgentWorkerModule {}
